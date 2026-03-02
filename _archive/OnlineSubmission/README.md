# Online Submission Web App

This directory contains a web application designed for students to complete worksheets online. It is intended to be accessed via a redirection from Canvas.

## Features

-   **Premium UI**: A modern, glassmorphism-inspired design with dynamic background animations.
-   **Canvas Integration**: Simulates authentication via URL parameters (`student_id`, `course_name`).
-   **Anti-Cheat Measures**:
    -   Disables Right-Click context menu.
    -   Blocks common developer tool shortcuts (`F12`, `Ctrl+Shift+I`, etc.).
    -   Prevents Paste operations on input fields.
    -   Includes a "Debugger Trap" to deter inspecting the page source.
-   **Database Storage**: Submissions are securely stored in a local SQLite database (`submissions.db`).

## Setup & usage

### Prerequisites
-   Python 3.x
-   `pip`

### Installation

1.  Navigate to the project root (parent of this directory).
2.  Install the required dependencies:
    ```bash
    pip install flask
    ```

### Running the Application

1.  Run the Flask server:
    ```bash
    python3 OnlineSubmission/app.py
    ```
2.  The server will start at `http://127.0.0.1:5000`.

### Accessing the Worksheet

To simulate a student accessing the worksheet from Canvas, use the following URL format:

```
http://127.0.0.1:5000/?student_id=YOUR_ID_HERE
```

Optional parameters:
-   `course_name`: Custom course title (default: Physics 113)
-   `assignment_name`: Custom assignment title (default: Newton's Laws Worksheet)

**Example:**
`http://127.0.0.1:5000/?student_id=12345&course_name=Physics%20101`

### Viewing Submissions

Submissions are stored in `submissions.db`. You can view them using `sqlite3`:

```bash
sqlite3 OnlineSubmission/submissions.db "SELECT * FROM submissions;"
```

## Directory Structure

-   `app.py`: Main Flask application handling routes and database logic.
-   `templates/index.html`: The HTML structure of the worksheet.
-   `static/style.css`: All styling rules.
-   `static/script.js`: Client-side logic including anti-cheat enforcement and form submission handling.
