export type CvLanguage = 'es' | 'en';

export type CvSectionKey = 'experiencias' | 'educaciones' | 'habilidades';

export type CvModelChoice =
  | 'auto'
  | 'gemini-helium'
  | 'gemini-4-hydrogen'
  | 'gemini-3.5-flash-lite';

export interface CvExperienceItem {
  lugar: string;
  cargo: string;
  fechaInicio: string;
  fechaFin: string;
  descripcion: string;
}

export interface CvEducationItem {
  lugar: string;
  titulo: string;
  fechaInicio: string;
  fechaFin: string;
  nota: string;
}

export interface CvSectionLabels {
  sobreMi: string;
  experiencia: string;
  educacion: string;
  habilidades: string;
  portafolio: string;
  github: string;
  telefono: string;
  correo: string;
  lenguajesProgramacion: string;
  idiomas: string;
}

export interface CvPageTune {
  gapScale: number;
  lineHeightScale: number;
  fontScale: number;
  fillPage: boolean;
}

export interface GeneratedCvDraft {
  language: CvLanguage;
  ofertaTexto: string;
  empresaSlug: string;
  pdfFileName: string;
  nombreLinea1: string;
  nombreLinea2: string;
  carrera: string;
  ubicacion: string;
  telefono: string;
  correo: string;
  portafolioUrl: string;
  githubUrl: string;
  sobreMi: string;
  experiencias: CvExperienceItem[];
  educaciones: CvEducationItem[];
  habilidadesLineas: string[];
  sectionLabels: CvSectionLabels;
  pageTune: CvPageTune;
  /** Secciones ocultas en la vista previa y en el PDF. */
  hiddenSections?: CvSectionKey[];
  /** Exportación con fondo oscuro y texto claro (tema oscuro para pantalla). */
  darkMode?: boolean;
  /** Id de la fila en cv_generations cuando el CV viene del historial. */
  generationId?: string;
}

export type CvGenerationPhase =
  | 'idle'
  | 'loading-profile'
  | 'generating-empresa'
  | 'generating-sobre-mi'
  | 'generating-habilidades'
  | 'localizing'
  | 'tuning-layout'
  | 'validating'
  | 'saving'
  | 'done'
  | 'error';
