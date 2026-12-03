# REST API Design
## Interactive Data Analysis Platform

### 1. API Overview

The backend provides a REST API built with Node.js and Express.

- Base URL: /api
- Data format: JSON
- Authentication: Server-side sessions
- Content type: application/json

### 2. Authentication Endpoints

| Method | Endpoint | Description | Access |
|---|---|---|---|
| POST | /auth/register | Register user | Public |
| POST | /auth/login | Log in | Public |
| POST | /auth/logout | Log out | Authenticated |
| GET | /auth/me | Get current user | Authenticated |

### 3. Dataset Endpoints

| Method | Endpoint | Description | Access |
|---|---|---|---|
| GET | /datasets | List datasets | Authenticated |
| POST | /datasets | Create dataset | Admin |
| GET | /datasets/:id | Get dataset details | Authenticated |
| PATCH | /datasets/:id | Update dataset | Admin |
| DELETE | /datasets/:id | Delete dataset | Admin |

### 4. Data Record Endpoints

| Method | Endpoint | Description | Access |
|---|---|---|---|
| GET | /datasets/:id/records | Retrieve paginated records | Authenticated |
| GET | /datasets/:id/stats | Retrieve dataset statistics | Authenticated |
| GET | /datasets/:id/export | Export dataset records | Authenticated |

Supported query parameters for records:

- page: Page number, default 1.
- limit: Records per page, default 25, maximum 100.
- search: Search term.
- category: Filter by category.
- region: Filter by region.
- sortBy: Approved sorting field.
- order: ASC or DESC.

Example:

GET /api/datasets/1/records?page=1&limit=25&category=Sales&order=DESC

### 5. Saved Analysis Endpoints

| Method | Endpoint | Description | Access |
|---|---|---|---|
| POST | /analyses | Save analysis | Authenticated |
| GET | /analyses | List current user's analyses | Authenticated |
| GET | /analyses/:id | Get analysis details | Owner or Admin |
| PATCH | /analyses/:id | Update analysis | Owner or Admin |
| DELETE | /analyses/:id | Delete analysis | Owner or Admin |

### 6. Request Validation

All incoming data must be validated on the server using Zod.

Examples:
- Email must have a valid format.
- Password must meet the configured minimum length.
- Dataset names cannot be empty.
- Page and limit must be valid positive integers.
- Sorting fields must be explicitly allowed.
- Record filters must use supported fields.

Invalid requests return HTTP 400.

### 7. Authentication and Authorization

- Public routes allow unauthenticated access.
- Protected routes require a valid session.
- Administrator routes require the admin role.
- Users may only access their own saved analyses unless they are administrators.
- Permissions must be enforced by the backend, not just hidden in the frontend.

### 8. Response Format

Successful response example:

{
  "success": true,
  "data": {
    "id": 1,
    "name": "Example dataset"
  }
}

Paginated response example:

{
  "success": true,
  "data": [],
  "pagination": {
    "page": 1,
    "limit": 25,
    "total": 100000,
    "totalPages": 400
  }
}

Error response example:

{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request data"
  }
}

### 9. HTTP Status Codes

- 200: Successful request.
- 201: Resource created.
- 400: Invalid request.
- 401: Authentication required.
- 403: Permission denied.
- 404: Resource not found.
- 409: Resource conflict.
- 500: Internal server error.

### 10. Performance Considerations

- Use server-side pagination.
- Avoid returning unnecessary columns.
- Apply database indexes to frequent filters.
- Use database aggregation where appropriate.
- Never retrieve all 100,000 records just to display one page.
- Measure query performance for DBP experiments.

### 11. WRK API Boundary

Heavy browser computations are performed in Web Workers in the frontend.

The frontend may retrieve the necessary dataset records through the API, then send computation data to the Worker.

The Worker does not directly access the database.

### 12. DBP API Boundary

Database filtering, sorting, pagination and aggregation are handled by the backend.

The backend uses Sequelize and SQLite to execute database queries and enforce data access rules.