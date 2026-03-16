import { jsPDF } from 'jspdf';
import type { BinaryFiles } from '@excalidraw/excalidraw/types';
import type { ExcalidrawElement, NonDeleted } from '@excalidraw/excalidraw/element/types';
import { Lab, Submission, User } from './types';
import { getWhiteboardPdfSummary, normalizeWhiteboardAnswer } from './whiteboard';

const DATA_START_MARKER = 'GRAVITON_DATA_START';
const DATA_END_MARKER = 'GRAVITON_DATA_END';
const MM_PER_PX = 0.264583;

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to load diagram image.'));
    image.src = src;
  });

const svgToPngDataUrl = async (svg: SVGSVGElement): Promise<{ dataUrl: string; width: number; height: number }> => {
  const serialized = new XMLSerializer().serializeToString(svg);
  const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialized)}`;
  const image = await loadImage(encoded);

  const width = image.naturalWidth || Number(svg.getAttribute('width')) || 800;
  const height = image.naturalHeight || Number(svg.getAttribute('height')) || 450;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Failed to create whiteboard canvas context.');
  }

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width,
    height,
  };
};

const renderWhiteboardDiagram = async (value: Submission['answers'][string]) => {
  const answer = normalizeWhiteboardAnswer(value);
  if (!answer.scene?.elements?.length) {
    return null;
  }

  const { exportToSvg } = await import('@excalidraw/excalidraw');

  const svg = await exportToSvg({
    elements: answer.scene.elements as readonly NonDeleted<ExcalidrawElement>[],
    appState: {
      viewBackgroundColor:
        typeof answer.scene.appState?.viewBackgroundColor === 'string'
          ? answer.scene.appState.viewBackgroundColor
          : '#ffffff',
      exportBackground: true,
    },
    files: (answer.scene.files ?? null) as BinaryFiles | null,
    exportPadding: 12,
    skipInliningFonts: true,
  });

  return svgToPngDataUrl(svg);
};

export class PDFService {
  static async generateLabPDF(lab: Lab, submission: Submission, user: User) {
    // Create PDF without compression to make text extraction easier/reliable
    const doc = new jsPDF({
      compress: false,
      unit: 'mm',
      format: 'a4'
    });

    let y = 20;
    const margin = 20;
    const pageWidth = doc.internal.pageSize.width;
    const contentWidth = pageWidth - (margin * 2);

    // -- Header --
    doc.setFontSize(18);
    doc.setFont('helvetica', 'bold');
    doc.text(lab.title, margin, y);
    y += 10;

    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text(`Student: ${user.name} (${user.username})`, margin, y);
    y += 5;
    doc.text(`Date: ${new Date().toLocaleDateString()}`, margin, y);
    y += 5;
    doc.text(`Submission ID: ${submission.studentId}_${submission.labId}`, margin, y);
    y += 15;

    // -- Content --
    doc.setFontSize(11);

    for (const section of lab.sections) {
      // Check for page break
      if (y > 250) {
        doc.addPage();
        y = 20;
      }

      // Section Title
      doc.setFont('helvetica', 'bold');
      doc.text(section.title, margin, y);
      y += 7;

      if (section.description) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(10);
        const descLines = doc.splitTextToSize(section.description, contentWidth);
        doc.text(descLines, margin, y);
        y += (descLines.length * 5) + 5;
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);

      for (const field of section.fields) {
        // Page break check
        if (y > 250) {
            doc.addPage();
            y = 20;
        }

        const answer = submission.answers[field.id] || '';

        // Question Label
        doc.setFont('helvetica', 'bold');
        const labelLines = doc.splitTextToSize(field.label, contentWidth);
        doc.text(labelLines, margin, y);
        y += (labelLines.length * 5);

        // Answer
        doc.setFont('helvetica', 'normal');
        
        let answerText = '';
        let diagramImage: Awaited<ReturnType<typeof renderWhiteboardDiagram>> = null;
        if (field.type === 'table' && field.tableConfig) {
             // For tables, we just dump a formatted string for now to keep it simple
             // A proper table implementation would require auto-table plugin
             answerText = '(Table Data see below)\n';
             field.tableConfig.rows.forEach((row, rIdx) => {
                 answerText += `${row}: `;
                 field.tableConfig!.columns.forEach((col, cIdx) => {
                     const cellId = `${field.id}_${rIdx}_${cIdx}`;
                     const val = submission.answers[cellId] || '-';
                     answerText += `[${val}] `;
                 });
                 answerText += '\n';
             });
        } else if (field.type === 'whiteboard') {
             answerText = getWhiteboardPdfSummary(answer);
             try {
               diagramImage = await renderWhiteboardDiagram(answer);
             } catch (error) {
               console.warn('PDFService: Failed to render whiteboard diagram for PDF.', error);
             }
        } else {
             answerText = String(answer);
        }

        const answerLines = doc.splitTextToSize(answerText, contentWidth - 5);
        
        // Simple graphical indication of an answer block
        doc.setDrawColor(200);
        doc.setFillColor(245, 245, 245);
        const textHeight = (answerLines.length * 5) + 4;
        let diagramHeight = 0;
        let diagramWidth = 0;

        if (diagramImage) {
          const maxDiagramWidth = contentWidth - 4;
          diagramWidth = Math.min(maxDiagramWidth, diagramImage.width * MM_PER_PX);
          diagramHeight = Math.max(35, (diagramImage.height / diagramImage.width) * diagramWidth);
        }

        const blockHeight = textHeight + (diagramImage ? diagramHeight + 4 : 0);
        
        // Check if block fits
        if (y + blockHeight > 270) {
            doc.addPage();
            y = 20;
        }

        doc.rect(margin, y, contentWidth, blockHeight, 'F');
        let blockY = y + 5;

        if (diagramImage) {
          doc.addImage(diagramImage.dataUrl, 'PNG', margin + 2, blockY, diagramWidth, diagramHeight);
          blockY += diagramHeight + 4;
        }

        doc.text(answerLines, margin + 2, blockY);
        
        y += blockHeight + 8;
      }

      y += 5; // Extra space between sections
    }


    // -- EMBED DATA --
    // We append a new page just for the data to ensure it doesn't overlap/mess up layout
    doc.addPage();
    doc.setFontSize(1);
    doc.setTextColor(255, 255, 255); // White text
    
    const payload = JSON.stringify(submission);
    // Base64 encode to avoid weird character issues in PDF stream
    const encoded = btoa(encodeURIComponent(payload)); 
    // encoding URI component handles unicode, btoa handles safe chars
    
    const dataBlock = `${DATA_START_MARKER}${encoded}${DATA_END_MARKER}`;
    
    // Split into chunks if too long (though simple text dump usually handles it)
    doc.text(dataBlock, 10, 10, { maxWidth: 100 });
    
    doc.save(`Lab_${lab.id}_${user.username}.pdf`);
  }

  static async parseLabPDF(file: File): Promise<Submission | null> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      // We read as text because uncompressed PDF contains the plain text strings we wrote
      reader.readAsText(file);

      reader.onload = (e) => {
        const content = e.target?.result as string;
        if (!content) return resolve(null);

        // Find markers
        // Regex needs to be robust against newlines created by splitTextToSize or internal PDF formatting
        // However, since we wrote it as one block of text on a fresh page, it *should* remain relatively contiguous
        // but PDF streams might split it. 
        // With compress:false, the stream object often looks like: 
        // BT /F1 1 Tf ... (text) ... ET
        
        // Simple search for the markers
        const startIdx = content.indexOf(DATA_START_MARKER);
        const endIdx = content.indexOf(DATA_END_MARKER);

        if (startIdx === -1 || endIdx === -1) {
            console.error("PDFService: Markers not found in PDF.");
            return resolve(null);
        }

        try {
            // Extract content between markers
            let rawData = content.substring(startIdx + DATA_START_MARKER.length, endIdx);
            
            // Cleanup: PDF generation might introduce line breaks or parentheses escaping
            // If we used doc.text(), it puts it in () 
            // cleaning up typical PDF garbage if necessary.
            // But since we are reading the raw file, we might see: (GRAVITON...encoded...)
            // Our indexOf finds the marker inside the parens.
            
            // We just need to remove newlines if the PDF renderer added them
            rawData = rawData.replace(/\s/g, ''); 
            // Remove backslashes if escaped
            rawData = rawData.replace(/\\/g, '');


            // Decode
            const jsonString = decodeURIComponent(atob(rawData));
            const submission = JSON.parse(jsonString) as Submission;
            resolve(submission);
        } catch (err) {
            console.error("PDFService: Failed to parse data.", err);
            resolve(null);
        }
      };

      reader.onerror = (err) => reject(err);
    });
  }
}
