import re
import subprocess

text = """
                                             ​Introduction​

​Understanding the mechanisms of DNA and inheritance has been a fundamental shift in the​
"""

# Try to replicate the text exactly as it might appear
# I'll read the actual file in the script to be sure
def get_text():
    try:
        res = subprocess.run(
            ['pdftotext', '-layout', 'Course2/Ass1/submissions/sample.pdf', '-'],
            capture_output=True,
            text=False,
            check=True
        )
        return res.stdout.decode('utf-8', errors='replace')
    except Exception as e:
        print(e)
        return ""

full_text = get_text()
print(f"Text length: {len(full_text)}")

section_names = ["Introduction", "Methods", "Results", "Discussion", "Questions"]
sorted_names = sorted(section_names, key=len, reverse=True)
escaped_names = [re.escape(name) for name in sorted_names]

# Original regex
pattern_str = r'(?:^|\n)\s*(' + '|'.join(escaped_names) + r')\s*(?::)?\s*(?=\n|$)'
print(f"Pattern: {pattern_str}")

header_pattern = re.compile(pattern_str, re.IGNORECASE)
matches = list(header_pattern.finditer(full_text))

print(f"Matches found: {len(matches)}")
for m in matches:
    print(f"Match: '{m.group(0)}' -> '{m.group(1)}'")

# Let's try to find "Introduction" manually to see what's around it
idx = full_text.find("Introduction")
if idx != -1:
    print(f"Found 'Introduction' at {idx}")
    snippet = full_text[idx-20:idx+20]
    print(f"Snippet: {repr(snippet)}")
else:
    print("Could not find 'Introduction' string literal.")
