import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { User } from '@supabase/supabase-js';
import { AsyncPipe } from '@angular/common';
import { Observable } from 'rxjs';
import type { CvLanguage, CvModelChoice } from '../../../core/models/cv.models';
import { AiModelService } from '../../../core/services/ai-model.service';
import { CvDraftService } from '../../../core/services/cv-draft.service';
import { CvGenerationService } from '../../../core/services/cv-generation.service';
import { SupabaseService } from '../../../core/services/supabase.service';

@Component({
  selector: 'app-generate-cv-page',
  imports: [RouterLink, AsyncPipe],
  templateUrl: './generate-cv-page.html',
  styleUrl: './generate-cv-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GenerateCvPage implements OnInit {
  private readonly router = inject(Router);
  private readonly supabase = inject(SupabaseService);
  private readonly cvGeneration = inject(CvGenerationService);
  private readonly draftService = inject(CvDraftService);
  private readonly aiModel = inject(AiModelService);

  readonly user$: Observable<User | null> = this.supabase.user$;
  readonly ofertaTexto = signal('');
  readonly language = signal<CvLanguage>('es');
  readonly generating = signal(false);
  readonly models = this.aiModel.options;
  readonly selectedModel = this.aiModel.selectedModel;

  readonly phase = this.draftService.phase;
  readonly phaseMessage = this.draftService.phaseMessage;
  readonly errorMessage = this.draftService.errorMessage;

  ngOnInit(): void {
    void this.loadModelPreference();
  }

  private async loadModelPreference(): Promise<void> {
    const user = await this.supabase.waitForAuth();
    this.aiModel.loadForUser(user?.id ?? null);
  }

  updateOferta(value: string): void {
    this.ofertaTexto.set(value);
  }

  setLanguage(lang: CvLanguage): void {
    this.language.set(lang);
  }

  setModel(value: string): void {
    this.aiModel.setModel(value as CvModelChoice);
  }

  async handleGenerate(user: User): Promise<void> {
    if (!this.ofertaTexto().trim() || this.generating()) return;

    this.generating.set(true);
    this.draftService.clear();

    try {
      await this.cvGeneration.generateFromOferta(
        user,
        this.ofertaTexto(),
        this.language(),
      );
      await this.router.navigate(['/dashboard/generate-cv/preview']);
    } catch {
      // error already in draftService
    } finally {
      this.generating.set(false);
    }
  }
}
