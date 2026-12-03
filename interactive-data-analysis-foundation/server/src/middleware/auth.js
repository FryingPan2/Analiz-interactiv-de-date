
import { User } from '../models/index.js';

// Check whether the user is logged in.
export async function requireAuth(req, res, next) {
  try {
    const userId = req.session?.userId;

    if (!userId) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'You must be logged in to access this resource.',
      });
    }

    const user = await User.findByPk(userId);

    if (!user) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Your session is no longer valid.',
      });
    }

    // Attach the authenticated user to the request.
    req.user = user;

    next();
  } catch (error) {
    next(error);
  }
}

// Check whether the logged-in user has the required role.
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Authentication is required.',
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'Forbidden',
        message: 'You do not have permission to perform this action.',
      });
    }

    next();
  };
}
