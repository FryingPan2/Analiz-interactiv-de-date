
import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

// Only authenticated administrators can access this endpoint.
router.get(
  '/check',
  requireAuth,
  requireRole('admin'),
  (req, res) => {
    res.status(200).json({
      message: 'Admin access granted.',
      user: {
        id: req.user.id,
        username: req.user.username,
        role: req.user.role,
      },
    });
  }
);

export default router;
