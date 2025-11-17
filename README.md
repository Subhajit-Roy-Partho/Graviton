### How to use the grader

Don't forget to fill the .env file and course configuration files before running the grader scripts.

1. **setup1.py**: This script sets up the initial environment for the grader. Run this script first to install any necessary dependencies and configure settings.

   ```bash
   python setup1.py --input "Courses/NewtonLaws"
   ```
2. **grade2.py**: After setting up the environment, use this script to grade the assignments. It will evaluate the submissions based on predefined criteria.

   ```bash
   python grade2.py --input "Courses/Newton's Laws" --sections 1123 2234 --only-postlabs
   ```

3. **post3.py**: Finally, use this script to post the grades and feedback to the respective platforms or systems.

   ```bash
   python post3.py --input "Course/NewtonLaws" --sections 347970 347971
   ```

   ```bash
   python post3.py --input "Course/NewtonLaws" --dry-run
    ```