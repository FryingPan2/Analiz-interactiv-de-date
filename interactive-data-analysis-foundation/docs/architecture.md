# Architecture
# System Architecture
## Interactive Data Analysis Platform

### 1. Architecture Overview

The application uses a three-layer architecture:

1. Presentation Layer — React frontend.
2. Application Layer — Node.js and Express REST API.
3. Data Layer — SQLite relational database managed through Sequelize.

The frontend communicates with the backend through HTTP requests using JSON. The backend validates requests, enforces authentication and permissions, executes business logic and accesses the database.

### 2. Technology Stack

| Component | Technology |
|---|---|
| Frontend | React 19 |
| Build tool | Vite |
| Backend | Node.js LTS |
| API framework | Express |
| Database | SQLite |
| ORM | Sequelize 6 |
| Authentication | Express Session and bcrypt |
| Validation | Zod |
| Charts | Recharts |
| Background computation | Web Workers |
| Unit and integration tests | Vitest and Supertest |
| End-to-end tests | Playwright |
| Load testing | k6 |

### 3. System Components

#### Frontend
- Authentication pages.
- Main dashboard.
- Dataset explorer.
- Data analysis interface.
- Performance testing interface.
- Administration interface.

#### Backend
- Authentication and authorization.
- Dataset management.
- Record search and filtering.
- Statistical analysis services.
- Query optimization services.
- Export services.
- Input validation and error handling.

#### Database
- Users
- Datasets
- DataRecords
- SavedAnalyses
- Sessions

### 4. API Boundaries

The frontend must communicate with the backend through REST endpoints.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /api/auth/register | Register a user |
| POST | /api/auth/login | Authenticate |
| POST | /api/auth/logout | End session |
| GET | /api/auth/me | Current user |
| GET | /api/datasets | List datasets |
| POST | /api/datasets | Create dataset |
| GET | /api/datasets/:id | Dataset details |
| DELETE | /api/datasets/:id | Delete dataset |
| GET | /api/datasets/:id/records | Paginated records |
| GET | /api/datasets/:id/stats | Dataset statistics |
| POST | /api/analyses | Save an analysis |
| GET | /api/analyses | List saved analyses |
| GET | /api/analyses/:id | Analysis details |
| GET | /api/datasets/:id/export | Export CSV |

All API endpoints must validate inputs and return consistent JSON responses.

### 5. Database Design

#### Users
- id: Primary key
- name: User's name
- email: Unique email
- passwordHash: Hashed password
- role: analyst or admin
- createdAt
- updatedAt

#### Datasets
- id: Primary key
- name: Dataset name
- description
- createdBy: Foreign key referencing Users
- createdAt
- updatedAt

#### DataRecords
- id: Primary key
- datasetId: Foreign key referencing Datasets
- timestamp
- category
- value
- region
- createdAt
- updatedAt

#### SavedAnalyses
- id: Primary key
- userId: Foreign key referencing Users
- datasetId: Foreign key referencing Datasets
- name
- configuration
- results
- createdAt
- updatedAt

#### Sessions
- Session records managed through connect-session-sequelize.

### 6. Database Relationships

- One User can create many Datasets.
- One Dataset can contain many DataRecords.
- One User can save many SavedAnalyses.
- One Dataset can be referenced by many SavedAnalyses.

Foreign keys and database constraints enforce referential integrity.

### 7. Authentication and Authorization

- Passwords are hashed using bcrypt.
- Authentication uses server-side sessions.
- Sessions are stored in SQLite.
- Protected routes require authentication.
- Administrator-only operations require the admin role.
- The backend is responsible for enforcing permissions.

### 8. WRK — Browser Worker Computation

The platform will compare two approaches:

1. Main-thread computation.
2. Web Worker computation.

Both approaches will execute the same statistical operation on equivalent data.

Measurements:
- Execution time.
- UI responsiveness.
- Result equivalence.

The Web Worker will perform computation independently of the browser's main UI thread.

### 9. DBP — Data-Intensive Query Optimization

The platform will evaluate database performance using a seeded dataset containing at least 100,000 records.

The evaluation will include:
- Baseline query execution time.
- SQLite EXPLAIN QUERY PLAN.
- Appropriate database indexes.
- Optimized query execution time.
- Correct server-side pagination.
- Comparison of before-and-after results.

Indexes will be selected based on actual query patterns.

### 10. Error Handling and Validation

- Validate incoming requests using Zod.
- Return appropriate HTTP status codes.
- Use centralized Express error handling.
- Avoid exposing internal errors or sensitive information.
- Display useful error messages in the frontend.

### 11. Deployment Architecture

Development:
- React and Vite run on port 5173.
- Express runs on port 3000.
- SQLite stores persistent relational data.

Production:
- Build the React frontend into static assets.
- Run the Express backend as a Node.js service.
- Store the SQLite database in persistent storage.
- Configure environment variables and secure session settings.

### 12. Architectural Decisions

The initial architecture uses:

- JavaScript ES modules instead of TypeScript.
- SQLite instead of a separate database server.
- Sequelize instead of writing all SQL manually.
- REST instead of GraphQL.
- Web Workers instead of executing heavy browser computations on the main thread.

These decisions reduce setup complexity while supporting the project's functional and performance requirements.