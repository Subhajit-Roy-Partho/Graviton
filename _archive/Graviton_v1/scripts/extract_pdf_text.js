const fs = require('fs');
const pdf = require('pdf-parse');

const dataBuffer = fs.readFileSync('/Users/subhajitrouy/Documents/Github/PhysicsGrader/Graviton2/Worksheet/Lab_1_Measurements of a Table - Worksheet.docx.pdf');

pdf(dataBuffer).then(function(data) {
    console.log(data.text);
});
