
import 'dotenv/config';
import app, { sessionStore } from './app.js';
import { sequelize } from './db.js';
import './models/index.js';
import { ensureConstraints } from './db/constraints.js';

const port = Number(process.env.PORT || 3000);

async function startServer() {
  try {
    await sequelize.authenticate();
    console.log('SQLite database connection established.');

    await sequelize.sync();
    console.log('Database models synchronized successfully.');

    // sync() does not alter tables created earlier, so add new constraints.
    await ensureConstraints();

    await sessionStore.sync();
    console.log('Session table synchronized successfully.');

    app.listen(port, () => {
      console.log(`API server running at http://localhost:${port}`);
    });
  } catch (error) {
    console.error('Failed to start the server:', error);
    process.exit(1);
  }
}

startServer();
