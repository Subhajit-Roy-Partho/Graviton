import { jsPDF } from 'jspdf';
import { Lab, Submission, User } from './types';

const DATA_START_MARKER = 'GRAVITON_DATA_START';
const DATA_END_MARKER = 'GRAVITON_DATA_END';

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

    lab.sections.forEach(section => {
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

      section.fields.forEach(field => {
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
        } else {
             answerText = String(answer);
        }

        const answerLines = doc.splitTextToSize(answerText, contentWidth - 5);
        
        // Simple graphical indication of an answer block
        doc.setDrawColor(200);
        doc.setFillColor(245, 245, 245);
        const blockHeight = (answerLines.length * 5) + 4;
        
        // Check if block fits
        if (y + blockHeight > 270) {
            doc.addPage();
            y = 20;
        }

        doc.rect(margin, y, contentWidth, blockHeight, 'F');
        doc.text(answerLines, margin + 2, y + 5);
        
        y += blockHeight + 8;
      });

      y += 5; // Extra space between sections
    });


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
