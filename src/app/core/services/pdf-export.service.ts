import { Injectable } from '@angular/core';
import { CV_LAYOUT } from '../constants/cv-layout.constants';

export interface PdfExportOptions {
  /** PDF con fondo oscuro y texto claro (tema oscuro para pantalla). */
  dark?: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class PdfExportService {
  async downloadElementAsPdf(
    element: HTMLElement,
    fileName: string,
    options?: PdfExportOptions,
  ): Promise<void> {
    const pdf = await this.renderPdf(element, options);
    pdf.save(`${this.safeFileName(fileName)}.pdf`);
  }

  /** Genera el PDF como Blob (para subirlo a Storage y compartir un enlace). */
  async elementToPdfBlob(element: HTMLElement, options?: PdfExportOptions): Promise<Blob> {
    const pdf = await this.renderPdf(element, options);
    return pdf.output('blob');
  }

  safeFileName(fileName: string): string {
    return fileName.replace(/\.pdf$/i, '').replace(/[^\w\-]+/g, '_') || 'CV';
  }

  private async renderPdf(element: HTMLElement, options?: PdfExportOptions) {
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
      import('html2canvas'),
      import('jspdf'),
    ]);

    const canvas = await html2canvas(element, {
      scale: 2,
      useCORS: true,
      logging: false,
      backgroundColor: options?.dark ? '#12100d' : '#ffffff',
    });

    const imgData = canvas.toDataURL('image/png');
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'in',
      format: 'letter',
    });

    const pageWidth = CV_LAYOUT.page.widthIn;
    const pageHeight = CV_LAYOUT.page.heightIn;
    const imgWidth = pageWidth;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    if (imgHeight <= pageHeight) {
      pdf.addImage(imgData, 'PNG', 0, 0, imgWidth, imgHeight);
    } else {
      pdf.addImage(imgData, 'PNG', 0, 0, imgWidth, pageHeight);
    }

    return pdf;
  }
}
