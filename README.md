<div align="center">

# EduTrack

**Student performance dashboard with marks, GPA, targets, PDF reports and an AI study assistant**

<p><img src="docs/demo.gif" alt="EduTrack: student login, dashboard, charts, recommendations and EduBot" width="880"></p>

[![Live app](https://img.shields.io/badge/Live%20app-maffi.pythonanywhere.com-16a34a?style=for-the-badge)](https://maffi.pythonanywhere.com/)
[![Browser demo](https://img.shields.io/badge/Try%20the%20demo-GitHub%20Pages-4e54c8?style=for-the-badge&logo=githubpages&logoColor=white)](https://maffi-devi.github.io/EduTrack/)
[![Python](https://img.shields.io/badge/Python-3.12-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://www.python.org/)
[![Flask](https://img.shields.io/badge/Flask-000000?style=for-the-badge&logo=flask&logoColor=white)](https://flask.palletsprojects.com/)
[![SQLite](https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Groq](https://img.shields.io/badge/AI-Groq-f55036?style=for-the-badge)](https://groq.com/)

</div>

## About

I teach programming at a computer institute, and students rarely know which subject is pulling their grade down until the result comes out. EduTrack lets a student enter marks semester by semester, set a target for each subject, and see at once where they stand, with an assistant they can ask for a study plan. The teacher (admin) sees the whole class in one place.

## Features

**For students**
- Register and log in, marks per semester and subject
- Grade, GPA per subject and CGPA, calculated automatically
- Targets per subject, compared with actual marks (achieved / gap)
- Performance vs target chart and subject-wise study recommendations
- Exam timetable and study notes
- One-click PDF performance report
- **EduBot**, an academic assistant powered by Groq, with an offline fallback when no API key is set

**For the admin (teacher)**
- Class totals, overall average and students with a failed subject
- Semester-wise summary and top performers
- Searchable list of students, a detail page and PDF report for each

<p align="center"><img src="docs/admin-panel.png" alt="EduTrack admin panel" width="880"></p>

*Screenshots use a demo student created on a local copy, not real student data.*

## How it works

```mermaid
flowchart LR
    S[Student] --> F[Flask app]
    A[Admin] --> F
    F --> C[Controllers<br>auth, dashboard, admin]
    C --> M[Models]
    M --> D[(SQLite)]
    C --> P[ReportLab<br>PDF report]
    C --> B{GROQ_API_KEY<br>set?}
    B -- yes --> G[Groq LLM<br>EduBot answers]
    B -- no --> O[Offline answers]
```

The code follows a simple MVC layout:

```
EduTrack/
├── app.py              # app setup, security settings, admin bootstrap
├── controllers/        # auth, dashboard (marks, targets, notes, exams, chat, PDF), admin
├── models/             # users, marks, targets, notes, timetable
├── database/db.py      # SQLite connection and schema
├── templates/          # Jinja2 pages
└── static/             # CSS and JavaScript
```

Security basics are built in: hashed passwords (Werkzeug), CSRF tokens on every form, secrets read from environment variables, and `.env` kept out of Git.

## Tech stack

| Layer | Tools |
| --- | --- |
| Backend | Python, Flask, Jinja2 |
| Database | SQLite |
| AI | Groq API (EduBot) |
| Reports | ReportLab (PDF) |
| Frontend | HTML, CSS, JavaScript, Chart.js |
| Hosting | PythonAnywhere, Render (`render.yaml`, `Procfile`) |

## Run locally

```bash
git clone https://github.com/Maffi-Devi/EduTrack.git
cd EduTrack
pip install -r requirements.txt
cp .env.example .env      # Windows: Copy-Item .env.example .env
```

Set these values in `.env`:

```env
GROQ_API_KEY=your_groq_api_key        # optional, EduBot works offline without it
SECRET_KEY=a_long_random_secret
ADMIN_PASSWORD=a_strong_admin_password
```

```bash
python app.py
```

Open http://127.0.0.1:5000. An `admin` account is created on first start with `ADMIN_PASSWORD`.

Hosting steps for PythonAnywhere and Render are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Browser demo

A static version of EduTrack runs on GitHub Pages: **[maffi-devi.github.io/EduTrack](https://maffi-devi.github.io/EduTrack/)**. It has the same screens and the same grade, GPA and target rules as the Flask app, with sample students and one-click demo logins (student and admin). Data is kept in the visitor's browser (localStorage) instead of SQLite, the PDF report is built in the browser, and EduBot uses its offline answers. The code is in [`docs/`](docs).

## Roadmap

- EduBot answers grounded in course notes (O-Level / CCC) with retrieval (RAG), showing the source of each answer
- A 100-question evaluation set to measure answer quality
- Docker image

## Author

**Maffi Bhall**, AI Engineer · [Portfolio](https://maffi-devi.github.io/) · [LinkedIn](https://www.linkedin.com/in/bhallmaffi/) · [GitHub](https://github.com/Maffi-Devi)

This project is provided for educational and demonstration purposes.
