// node scripts/extract-pdf-submission-json.js <path-to-your-pdf-file> output.json

const fs = require('fs');
const path = require('path');

const DATA_START_MARKER = 'GRAVITON_DATA_START';
const DATA_END_MARKER = 'GRAVITON_DATA_END';

function extractData(filePath, outputPath) {
    if (!fs.existsSync(filePath)) {
        console.error(`Error: File not found: ${filePath}`);
        process.exit(1);
    }

    const content = fs.readFileSync(filePath, 'utf8');

    const startIdx = content.indexOf(DATA_START_MARKER);
    const endIdx = content.indexOf(DATA_END_MARKER);

    if (startIdx === -1 || endIdx === -1) {
        console.error('Error: valid Graviton data markers not found in this PDF.');
        process.exit(1);
    }

    try {
        let rawData = content.substring(startIdx + DATA_START_MARKER.length, endIdx);
        
        // PDF content is often split into chunks like: (Part1) Tj T* (Part2) Tj
        // Since Base64 chars do not include '(' or ')', we can safely assume any ')' 
        // marks the end of a chunk and '(' marks the start of the next.
        // We replace ")...(" with empty string to join them.
        const cleanData = rawData.replace(/\).*?\(/gs, '');

        // Just in case, remove any lingering whitespace/newlines
        const finalData = cleanData.replace(/\s/g, '');

        // Decode
        const jsonString = decodeURIComponent(atob(finalData));
        const data = JSON.parse(jsonString);

        // Transform to desired format
        if (data.studentId && data.studentName) {
            data.student = {
                name: data.studentName,
                id: data.studentId
            };
            delete data.studentName;
            delete data.studentId;
        }

        const jsonOutput = JSON.stringify(data, null, 2);

        if (outputPath) {
            fs.writeFileSync(outputPath, jsonOutput);
            console.log(`Success! Data extracted to ${outputPath}`);
        } else {
            console.log(jsonOutput);
        }

    } catch (error) {
        console.error('Error parsing data:', error.message);
        // Debugging help
        // console.error('Raw snippet:', content.substring(startIdx, startIdx + 50) + '...');
        process.exit(1);
    }
}

// Usage
const args = process.argv.slice(2);
if (args.length < 1) {
    console.log('Usage: node scripts/extract-pdf-submission-json.js <input_pdf_path> [output_json_path]');
    process.exit(0);
}

extractData(args[0], args[1]);
