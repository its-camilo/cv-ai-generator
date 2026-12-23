import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import type { GeneratedCvDraft } from '../../../core/models/cv.models';
import { CvDraftService } from '../../../core/services/cv-draft.service';
import { CvHistoryItem, CvHistoryService } from '../../../core/services/cv-history.service';
import { SupabaseService } from '../../../core/services/supabase.service';
import { computePageTune } from '../../../core/utils/cv-page-tune';
import { CV_RETENTION_DAYS } from '../../../core/utils/cv-retention';

@Component({
  selector: 'app-cv-history-page',
  imports: [RouterLink, DatePipe],
  templateUrl: './cv-history-page.html',
  styleUrl: './cv-history-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CvHistoryPage implements OnInit {
  private readonly history = inject(CvHistoryService);
  private readonly draftService = inject(CvDraftService);
  private readonly router = inject(Router);
  private readonly supabase = inject(SupabaseService);

  readonly retentionDays = CV_RETENTION_DAYS;
  readonly items = signal<CvHistoryItem[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly busyId = signal<string | null>(null);

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.items.set(await this.history.listRecent(30));
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'No se pudo cargar el historial.');
    } finally {
      this.loading.set(false);
    }
  }

  openItem(item: CvHistoryItem): void {
    if (!item.draft) return;
    this.useDraft(item, { ...item.draft, generationId: item.id });
  }

  async duplicateItem(item: CvHistoryItem): Promise<void> {
    if (!item.draft || this.busyId()) return;
    const user = await this.supabase.waitForAuth();
    if (!user) {
      this.error.set('Inicia sesión para duplicar un CV.');
      return;
    }
    this.busyId.set(item.id);
    this.error.set(null);
    try {
      const copy: GeneratedCvDraft = {
        ...item.draft,
        generationId: undefined,
        pdfFileName: `${item.pdfFileName.replace(/\.pdf$/i, '')} copia`,
      };
      await this.history.saveGeneratedDraft(user, copy);
      await this.load();
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'No se pudo duplicar el CV.');
    } finally {
      this.busyId.set(null);
    }
  }

  async deleteItem(item: CvHistoryItem): Promise<void> {
    if (this.busyId()) return;
    this.busyId.set(item.id);
    this.error.set(null);
    try {
      await this.history.deleteGeneration(item);
      this.items.update((list) => list.filter((row) => row.id !== item.id));
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'No se pudo eliminar el CV.');
    } finally {
      this.busyId.set(null);
    }
  }

  private useDraft(item: CvHistoryItem, draft: GeneratedCvDraft): void {
    this.draftService.setDraft({ ...draft, pageTune: computePageTune(draft) });
    if (item.ofertaTexto) {
      this.draftService.updateDraft((current) => ({ ...current, ofertaTexto: item.ofertaTexto ?? '' }));
    }
    void this.router.navigate(['/dashboard/generate-cv/preview']);
  }
}
