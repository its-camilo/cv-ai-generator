import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  AfterViewInit,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  CdkDrag,
  CdkDragDrop,
  CdkDragHandle,
  CdkDropList,
  moveItemInArray,
} from '@angular/cdk/drag-drop';
import { CV_EDITOR_LABELS } from '../../../core/constants/cv-layout.constants';
import type {
  CvEducationItem,
  CvExperienceItem,
  CvSectionKey,
  GeneratedCvDraft,
} from '../../../core/models/cv.models';
import { CvDraftService } from '../../../core/services/cv-draft.service';
import { CvGenerationService } from '../../../core/services/cv-generation.service';
import { PdfExportService } from '../../../core/services/pdf-export.service';
import {
  CvShareService,
  SHARE_EXPIRY_OPTIONS,
  type CvShareLink,
  type ShareExpiryDays,
} from '../../../core/services/cv-share.service';
import { normalizeCvDraftSections, validateHabilidadesLineas, validateSobreMi } from '../../../core/utils/cv-validation';
import {
  computePageTune,
  isCvSectionHidden,
  measurePageOverflow,
  refinePageTuneFromElement,
} from '../../../core/utils/cv-page-tune';
import { createGlobantAiLeadE2eDraft } from '../../../core/testing/cv-e2e-fixture';
import { CvDocument } from './cv-document/cv-document';

const CV_PAGE_WIDTH_PX = 8.5 * 96;
const SECTION_KEYS: readonly CvSectionKey[] = ['experiencias', 'educaciones', 'habilidades'];

@Component({
  selector: 'app-cv-preview-page',
  imports: [RouterLink, CvDocument, CdkDrag, CdkDragHandle, CdkDropList],
  templateUrl: './cv-preview-page.html',
  styleUrl: './cv-preview-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CvPreviewPage implements OnInit, AfterViewInit {
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly draftService = inject(CvDraftService);
  private readonly cvGeneration = inject(CvGenerationService);
  private readonly pdfExport = inject(PdfExportService);
  private readonly cvShare = inject(CvShareService);

  readonly printRoot = viewChild<ElementRef<HTMLElement>>('printRoot');
  readonly paperWrap = viewChild<ElementRef<HTMLElement>>('paperWrap');

  readonly draft = this.draftService.draft;
  readonly paperScale = signal(1);
  readonly aiLoading = signal(false);
  readonly aiError = signal<string | null>(null);
  readonly downloadLoading = signal(false);
  readonly shareLoading = signal(false);
  readonly shareLink = signal<string | null>(null);
  readonly shareCopied = signal(false);
  readonly shareExpiry = signal<ShareExpiryDays>(7);
  readonly shareLinks = signal<CvShareLink[]>([]);
  readonly shareLinksLoading = signal(false);
  readonly shareRevokingId = signal<string | null>(null);
  readonly darkPdf = signal(false);
  readonly refineSobreInstruction = signal('');
  readonly refineSkillsInstruction = signal('');
  readonly editorLabels = CV_EDITOR_LABELS;
  readonly expiryOptions = SHARE_EXPIRY_OPTIONS;

  ngOnInit(): void {
    this.loadLayoutE2eFixtureIfRequested();

    if (!this.draftService.hasDraft()) {
      void this.router.navigate(['/dashboard/generate-cv']);
      return;
    }
    this.normalizeDraftIfNeeded();
    this.applyInitialPageTune();
    this.darkPdf.set(this.draftService.draft()?.darkMode ?? false);
    if (!this.isE2eLayoutRoute()) {
      void this.loadShareLinks();
    }
  }

  ngAfterViewInit(): void {
    this.setupPaperScale();
    void this.refinePageLayoutUntilStable();
  }

  private setupPaperScale(): void {
    const wrap = this.paperWrap()?.nativeElement;
    if (!wrap || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(([entry]) => {
      const target = entry.target as HTMLElement;
      const style = getComputedStyle(target);
      const paddingInline =
        (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
      const availableWidth = Math.max(0, entry.contentRect.width - paddingInline);
      const scale = availableWidth >= CV_PAGE_WIDTH_PX ? 1 : availableWidth / CV_PAGE_WIDTH_PX;
      this.paperScale.set(scale);
      this.cdr.markForCheck();
    });

    observer.observe(wrap);
    this.destroyRef.onDestroy(() => observer.disconnect());
  }

  private isE2eLayoutRoute(): boolean {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('e2e') === 'layout';
  }

  private loadLayoutE2eFixtureIfRequested(): void {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('e2e') !== 'layout') return;
    if (this.draftService.hasDraft()) return;

    const draft = createGlobantAiLeadE2eDraft();
    this.draftService.setDraft({ ...draft, pageTune: computePageTune(draft) });
  }

  private applyInitialPageTune(): void {
    const draft = this.draftService.draft();
    if (!draft) return;
    this.draftService.updateDraft((current) => ({
      ...current,
      pageTune: computePageTune(current),
    }));
  }

  private async refinePageLayoutUntilStable(): Promise<void> {
    for (let pass = 0; pass < 3; pass++) {
      const changed = this.refinePageLayout();
      if (!changed) break;
      this.cdr.detectChanges();
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }

  private refinePageLayout(): boolean {
    const draft = this.draftService.draft();
    const root = this.printRoot()?.nativeElement;
    const el = root?.querySelector('.cv-doc') as HTMLElement | null;
    if (!draft || !el) return false;

    const baseTune = draft.pageTune ?? computePageTune(draft);
    const refined = refinePageTuneFromElement(draft, el, baseTune);
    const metrics = measurePageOverflow(el);

    if (metrics.overflows) {
      const safer = computePageTune(draft);
      this.draftService.updateDraft((current) => ({ ...current, pageTune: safer }));
      return true;
    }

    if (
      refined.gapScale === baseTune.gapScale &&
      refined.lineHeightScale === baseTune.lineHeightScale &&
      refined.fontScale === baseTune.fontScale
    ) {
      return false;
    }

    this.draftService.updateDraft((current) => ({ ...current, pageTune: refined }));
    return true;
  }

  private normalizeDraftIfNeeded(): void {
    const current = this.draftService.draft();
    if (!current) return;

    const normalized = normalizeCvDraftSections(current.sobreMi, current.habilidadesLineas);
    if (
      normalized.sobreMi === current.sobreMi &&
      normalized.habilidadesLineas.join('\n') === current.habilidadesLineas.join('\n')
    ) {
      return;
    }

    this.draftService.updateDraft((draft) => ({
      ...draft,
      sobreMi: normalized.sobreMi,
      habilidadesLineas: normalized.habilidadesLineas,
    }));
  }

  /** Aplica un cambio que afecta el layout y recalcula el ajuste de 1 página. */
  private updateSectionsAndTune(updater: (current: GeneratedCvDraft) => GeneratedCvDraft): void {
    this.draftService.updateDraft((current) => {
      const next = updater(current);
      return { ...next, pageTune: computePageTune(next) };
    });
    this.cdr.detectChanges();
    void this.refinePageLayoutUntilStable();
  }

  updateField<K extends keyof GeneratedCvDraft>(field: K, value: GeneratedCvDraft[K]): void {
    this.draftService.updateDraft((current) => ({ ...current, [field]: value }));
  }

  updateExperiencia(index: number, field: string, value: string): void {
    this.draftService.updateDraft((current) => ({
      ...current,
      experiencias: current.experiencias.map((exp, i) =>
        i === index ? { ...exp, [field]: value } : exp,
      ),
    }));
  }

  updateEducacion(index: number, field: string, value: string): void {
    this.draftService.updateDraft((current) => ({
      ...current,
      educaciones: current.educaciones.map((edu, i) =>
        i === index ? { ...edu, [field]: value } : edu,
      ),
    }));
  }

  updateHabilidadLine(index: number, value: string): void {
    this.draftService.updateDraft((current) => ({
      ...current,
      habilidadesLineas: current.habilidadesLineas.map((line, i) =>
        i === index ? value : line,
      ),
    }));
  }

  sectionHidden(section: CvSectionKey): boolean {
    const current = this.draft();
    return current ? isCvSectionHidden(current, section) : false;
  }

  toggleSection(section: CvSectionKey, visible: boolean): void {
    this.updateSectionsAndTune((current) => {
      const hidden = new Set(current.hiddenSections ?? []);
      if (visible) hidden.delete(section);
      else hidden.add(section);
      return { ...current, hiddenSections: SECTION_KEYS.filter((key) => hidden.has(key)) };
    });
  }

  dropExperiencia(event: CdkDragDrop<CvExperienceItem[]>): void {
    if (event.previousIndex === event.currentIndex) return;
    this.updateSectionsAndTune((current) => {
      const experiencias = [...current.experiencias];
      moveItemInArray(experiencias, event.previousIndex, event.currentIndex);
      return { ...current, experiencias };
    });
  }

  dropEducacion(event: CdkDragDrop<CvEducationItem[]>): void {
    if (event.previousIndex === event.currentIndex) return;
    this.updateSectionsAndTune((current) => {
      const educaciones = [...current.educaciones];
      moveItemInArray(educaciones, event.previousIndex, event.currentIndex);
      return { ...current, educaciones };
    });
  }

  toggleDarkPdf(checked: boolean): void {
    this.darkPdf.set(checked);
    this.draftService.updateDraft((current) => ({ ...current, darkMode: checked }));
  }

  setShareExpiry(raw: string): void {
    this.shareExpiry.set(raw === 'never' ? null : raw === '30' ? 30 : 7);
  }

  validationErrors(): string[] {
    const d = this.draft();
    if (!d) return [];
    const errors = [...validateSobreMi(d.sobreMi).errors];
    if (!this.sectionHidden('habilidades')) {
      errors.push(...validateHabilidadesLineas(d.habilidadesLineas).errors);
    }
    return errors;
  }

  validationWarnings(): string[] {
    return this.validationErrors();
  }

  async refineSobreMi(): Promise<void> {
    const instruction = this.refineSobreInstruction().trim();
    if (!instruction) return;
    await this.runAi(async () => {
      await this.cvGeneration.refineSobreMi(instruction);
      this.refineSobreInstruction.set('');
    });
  }

  async refineHabilidades(): Promise<void> {
    const instruction = this.refineSkillsInstruction().trim();
    if (!instruction) return;
    await this.runAi(async () => {
      await this.cvGeneration.refineHabilidades(instruction);
      this.refineSkillsInstruction.set('');
    });
  }

  async downloadPdf(): Promise<void> {
    const d = this.draft();
    if (!d) return;
    this.downloadLoading.set(true);
    try {
      const dark = this.darkPdf();
      await this.withExportElement((el) =>
        this.pdfExport.downloadElementAsPdf(el, d.pdfFileName, { dark }),
      );
    } finally {
      this.downloadLoading.set(false);
    }
  }

  async generateShareLink(): Promise<void> {
    const d = this.draft();
    if (!d) return;
    this.shareLoading.set(true);
    this.shareLink.set(null);
    this.shareCopied.set(false);
    try {
      await this.withExportElement(async (el) => {
        const blob = await this.pdfExport.elementToPdfBlob(el, { dark: this.darkPdf() });
        const link = await this.cvShare.uploadAndCreateLink(
          blob,
          this.pdfExport.safeFileName(d.pdfFileName),
          {
            expiryDays: this.shareExpiry(),
            generationId: d.generationId ?? null,
          },
        );
        this.shareLink.set(link.url);
        this.shareLinks.update((links) => [link, ...links.filter((item) => item.id !== link.id)]);
      }, 'No se pudo generar el enlace. Intenta de nuevo.');
    } finally {
      this.shareLoading.set(false);
    }
  }

  async copyShareLink(link: string): Promise<void> {
    if (!link || !navigator.clipboard) return;
    await navigator.clipboard.writeText(link);
    this.shareCopied.set(true);
  }

  async loadShareLinks(): Promise<void> {
    this.shareLinksLoading.set(true);
    try {
      const links = await this.cvShare.listLinks(this.draft()?.generationId ?? null);
      this.shareLinks.set(links);
    } catch (error) {
      console.warn('[cv-preview] No se pudieron cargar los enlaces:', error);
      this.shareLinks.set([]);
    } finally {
      this.shareLinksLoading.set(false);
    }
  }

  async revokeShareLink(link: CvShareLink): Promise<void> {
    this.shareRevokingId.set(link.id);
    this.aiError.set(null);
    try {
      await this.cvShare.revokeLink(link.id);
      this.shareLinks.update((links) => links.filter((item) => item.id !== link.id));
      if (this.shareLink() === link.url) this.shareLink.set(null);
    } catch (error) {
      this.aiError.set(error instanceof Error ? error.message : 'No se pudo revocar el enlace.');
    } finally {
      this.shareRevokingId.set(null);
    }
  }

  /** Ajusta el layout, quita el escalado de vista previa y ejecuta la exportación. */
  private async withExportElement(
    exportFn: (el: HTMLElement) => Promise<void>,
    errorMessage = 'No se pudo generar el PDF. Intenta de nuevo.',
  ): Promise<void> {
    const d = this.draft();
    const root = this.printRoot()?.nativeElement;
    if (!d || !root) return;

    const normalized = normalizeCvDraftSections(d.sobreMi, d.habilidadesLineas);
    let pageTune = d.pageTune ?? computePageTune({ ...d, ...normalized });
    this.draftService.updateDraft((draft) => ({
      ...draft,
      sobreMi: normalized.sobreMi,
      habilidadesLineas: normalized.habilidadesLineas,
      pageTune,
    }));
    this.cdr.detectChanges();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const el = root.querySelector('.cv-doc') as HTMLElement | null;
    if (!el) return;

    pageTune = refinePageTuneFromElement({ ...d, ...normalized, pageTune }, el, pageTune);
    this.draftService.updateDraft((draft) => ({ ...draft, pageTune }));
    this.cdr.detectChanges();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const exportEl = root.querySelector('.cv-doc') as HTMLElement | null;
    if (!exportEl) return;

    const previousTransform = root.style.transform;
    root.style.transform = 'none';
    this.aiError.set(null);
    try {
      this.cdr.detectChanges();
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      await exportFn(exportEl);
    } catch (error) {
      console.error(errorMessage, error);
      this.aiError.set(errorMessage);
    } finally {
      root.style.transform = previousTransform;
      this.cdr.markForCheck();
    }
  }

  private async runAi(action: () => Promise<void>): Promise<void> {
    this.aiLoading.set(true);
    this.aiError.set(null);
    try {
      await action();
    } catch (error) {
      this.aiError.set(error instanceof Error ? error.message : 'Error con la IA');
    } finally {
      this.aiLoading.set(false);
    }
  }
}
