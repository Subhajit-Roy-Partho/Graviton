# Graviton Scripts

This directory contains utility scripts for managing Graviton assignments.

## download_canvas_submissions.py

Downloads student submissions from Canvas for a specific assignment based on the configuration in a submission folder's `main.yaml` file.

### Prerequisites

Install required Python packages:

```bash
pip install pyyaml python-dotenv canvasapi requests
```

### Usage

**Basic usage:**
```bash
python download_canvas_submissions.py <submission_folder>
```

**Example:**
```bash
# From the Graviton directory
python Scripts/download_canvas_submissions.py rubrics/MeasurementsOfATable

# From anywhere
python /path/to/graviton/scripts/python/download_canvas_submissions.py /path/to/rubrics/MeasurementsOfATable
```

**Options:**
- `--overwrite`: Overwrite existing submission files
- `--output <dir>`: Specify custom output directory (default: `<submission_folder>/downloads`)

**Example with options:**
```bash
python Scripts/download_canvas_submissions.py rubrics/MeasurementsOfATable --overwrite
```

### How It Works

1. The script reads the `main.yaml` file from the specified submission folder to get the `assignment_id`
2. It loads Canvas API credentials from the global `graviton/.env` file
3. Connects to Canvas and downloads all submissions for the assignment
4. Saves files to `<submission_folder>/downloads/<student_id>/` directory structure

### Configuration

The script requires:

1. **main.yaml** in the submission folder with:
   ```yaml
   course: "Assignment Name"
   assignment_id: 1234567
   ```

2. **graviton/.env** file with:
   ```
   CANVAS_API_TOKEN=your_token_here
   CANVAS_BASE_URL=https://your-institution.instructure.com
   CANVAS_COURSE_ID=your_course_id
   ```

### Output

Downloaded submissions are organized as:
```
rubrics/MeasurementsOfATable/
  downloads/
    1234567/           # Student Canvas ID
      submission.pdf
      data.xlsx
    7654321/
      submission.pdf
```

### Troubleshooting

**"CANVAS_API_TOKEN not found"**
- Make sure the `graviton/.env` file exists and contains valid Canvas credentials

**"assignment_id not found in main.yaml"**
- Check that `main.yaml` exists in the submission folder and contains the `assignment_id` field

**"Could not find Graviton project root"**
- The submission folder path must be inside a `Graviton` directory

---

## extract_submission_json_batch.py

Extracts embedded JSON data from Graviton PDF submissions and saves them as individual JSON files. This processes all downloaded PDFs and identifies which ones contain Graviton data.

### Prerequisites

All required packages are Python standard library - no additional installation needed!

### Usage

**Basic usage:**
```bash
python extract_submission_json_batch.py <submission_folder>
```

**Example:**
```bash
# From the Graviton directory
python Scripts/extract_submission_json_batch.py rubrics/MeasurementsOfATable

# Create a single combined JSON file instead
python Scripts/extract_submission_json_batch.py rubrics/MeasurementsOfATable --format combined

# Only extract web app PDFs (skip text-based parsing)
python Scripts/extract_submission_json_batch.py rubrics/MeasurementsOfATable --only-web
```

**Options:**
- `--format individual`: Create one JSON file per student (default)
- `--format combined`: Create a single JSON file with all submissions
- `--only-web`: Only extract PDFs with embedded data (web app submissions), skip text-based "Print to PDF" submissions

### How It Works

1. Scans all PDF files in `<submission_folder>/downloads/`
2. Looks for `GRAVITON_DATA_START` and `GRAVITON_DATA_END` markers
3. Extracts and decodes the embedded Base64-encoded JSON data
4. Transforms the data format (moves `studentName` and `studentId` into a `student` object)
5. Saves extracted data to `<submission_folder>/json_output/`

### Output

**Individual format** (default):
```
rubrics/MeasurementsOfATable/
  json_output/
    645846.json          # Canvas user ID
    730433.json
    ...
```

**Combined format**:
```
rubrics/MeasurementsOfATable/
  json_output/
    all_submissions.json  # All submissions in one file
```

### JSON Structure

Each extracted JSON file contains:
```json
{
  "labId": "lab-01",
  "section": "Guest",
  "answers": {
    "obj_concepts": "The purpose of this lab is...",
    "data_wooden_0_0": "175",
    ...
  },
  "student": {
    "name": "Student Name",
    "id": "student_canvas_id"
  },
  "_metadata": {
    "canvasUserId": "645846",
    "originalFilename": "Lab_lab-01_1223622816.pdf",
    "extractedAt": null
  }
}
```

### Important Notes

- **Not all PDFs contain Graviton data**: Students who didn't use the Graviton web app will have regular PDFs without embedded data. These will show warnings but won't stop the script.
- **Non-Graviton submissions**: The script will skip PDFs that don't contain the data markers and report them as warnings.

### Example Workflow

```bash
# 1. Download submissions
python Scripts/download_canvas_submissions.py rubrics/MeasurementsOfATable

# 2. Extract JSON from Graviton PDFs
python Scripts/extract_submission_json_batch.py rubrics/MeasurementsOfATable

# 3. Check results
ls rubrics/MeasurementsOfATable/json_output/
```

### Troubleshooting

**"No Graviton data markers found"**
- This PDF was not created by the Graviton web app
- Student likely filled out a traditional PDF or Word document

**"Failed to decode data"**
- The embedded data may be corrupted
- Try checking the PDF manually or ask the student to resubmit
