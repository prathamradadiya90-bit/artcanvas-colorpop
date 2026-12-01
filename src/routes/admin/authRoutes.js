const express = require('express');
const validate = require('../../middleware/validate');
const authController = require('../../controllers/admin/authController');

const router = express.Router();

router.post(
  '/login',
  validate({
    email: 'required|email',
    password: 'required|string',
  }),
  authController.login
);

module.exports = router;
