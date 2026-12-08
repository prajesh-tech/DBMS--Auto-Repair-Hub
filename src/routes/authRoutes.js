const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { verifyToken, requireAdmin, requireRole } = require('../middleware/authMiddleware');
const {
    validateEmployeeLink,
    validateUserIdParam,
    validateUpdateUser,
    validateLogin,
    validateRegister,
    validateChangePassword
} = require('../middleware/validationMiddleware');

router.get('/users', verifyToken, requireAdmin, authController.listUsers);
router.put('/users/:id', verifyToken, requireAdmin, validateUpdateUser, authController.updateUser);
router.delete('/users/:id', verifyToken, requireAdmin, validateUserIdParam, authController.deleteUser);
router.post('/users/:id/reset-password', verifyToken, requireAdmin, validateUserIdParam, authController.resetUserPassword);
router.put('/users/:id/employee', verifyToken, requireAdmin, validateEmployeeLink, authController.linkEmployee);
router.post('/login', validateLogin, authController.login);
router.post('/register', verifyToken, requireAdmin, validateRegister, authController.register);
router.post('/refresh', authController.refreshToken);
router.post('/logout', authController.logout);
router.post('/change-password', verifyToken, requireRole(['admin', 'staff', 'mechanic']), validateChangePassword, authController.changePassword);
router.get('/me', verifyToken, requireRole(['admin', 'staff', 'mechanic']), authController.getMe);

module.exports = router;
