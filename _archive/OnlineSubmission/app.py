import os
import sqlite3
import json
from datetime import datetime
from flask import Flask, render_template, request, g, jsonify

app = Flask(__name__)
app.config['DATABASE'] = os.path.join(app.root_path, 'submissions.db')

def get_db():
    db = getattr(g, '_database', None)
    if db is None:
        db = g._database = sqlite3.connect(app.config['DATABASE'])
        db.row_factory = sqlite3.Row
    return db

@app.teardown_appcontext
def close_connection(exception):
    db = getattr(g, '_database', None)
    if db is not None:
        db.close()

def init_db():
    with app.app_context():
        db = get_db()
        with app.open_resource('schema.sql', mode='r') as f:
            db.cursor().executescript(f.read())
        db.commit()

@app.route('/')
def index():
    student_id = request.args.get('student_id', '')
    course_name = request.args.get('course_name', 'Physics 113')
    assignment_name = request.args.get('assignment_name', 'Newton\'s Laws Worksheet')
    
    # In a real scenario, we might validate the student_id or check for existing submissions
    
    return render_template('index.html', 
                           student_id=student_id, 
                           course_name=course_name,
                           assignment_name=assignment_name)

@app.route('/submit', methods=['POST'])
def submit():
    try:
        data = request.form.to_dict()
        student_id = data.get('student_id')
        
        if not student_id:
            return jsonify({'status': 'error', 'message': 'Missing Student ID'}), 400

        # Extract answer fields
        answers = {k: v for k, v in data.items() if k != 'student_id'}
        
        db = get_db()
        cursor = db.cursor()
        
        # Insert submission
        cursor.execute(
            'INSERT INTO submissions (student_id, submission_data, timestamp) VALUES (?, ?, ?)',
            (student_id, json.dumps(answers), datetime.now().isoformat())
        )
        db.commit()
        
        return jsonify({'status': 'success', 'message': 'Submission received successfully!'})
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500

if __name__ == '__main__':
    if not os.path.exists(app.config['DATABASE']):
        # Auto-initialize DB if it doesn't exist
        with app.app_context():
            # We need to create the schema file first or define it inline. 
            # I will define a simple init function that runs raw SQL for this simplified setup.
            db = get_db()
            db.execute('''
                CREATE TABLE IF NOT EXISTS submissions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    student_id TEXT NOT NULL,
                    submission_data TEXT NOT NULL,
                    timestamp TEXT NOT NULL
                )
            ''')
            db.commit()
            print("Database initialized.")
            
    app.run(debug=True, port=5000)
