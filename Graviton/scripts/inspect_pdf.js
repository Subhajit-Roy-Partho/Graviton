const getPdf = require('pdf-parse');
console.log('Keys:', Object.keys(getPdf));
if (getPdf.default) {
    console.log('Default export type:', typeof getPdf.default);
}
if (getPdf.PDFParse) {
    console.log('PDFParse type:', typeof getPdf.PDFParse);
}

