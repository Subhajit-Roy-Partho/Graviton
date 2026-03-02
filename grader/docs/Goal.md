# Goal

Take all students from "PostLab _Newton's Laws_ Quiz Student Analysis Report"
Generate a sqlite database with name, id, section, section_id
Two tasks:
(a). Grade lab
(b). Grade PostLab

The `submissoins/` directory contains the labs of all the students as bunch of PDFs, and images. If the student uploads, PDFs, there is a pdf, if they upload an image, there are a bunch of images.
The names of all the files have the name of the students in there.

Go through the `submissions/` directory and take out all files for a particular student. If its a PDF, convert them to temp images. Either way, get the images and parse them into html using the ocr-system-prompt.txt to HTML and store it in the sqlite data base.

For the postlab, `PostLab _Newton's Laws_ Quiz Student Analysis Report.csv` from earlier, contains all the postlab questions and answers. Store them for each student in the sqlite database too.

Then finally, for grading, you have the `PHY 113_Lab_Newtons Laws.pdf` as reference. Convert it to images and parse it to OCR and save it as a text file as well. Then, you will send a grading request with all the lab manual, and the relavant question and student's answer. Then store a grade for each question in the sqlite database
