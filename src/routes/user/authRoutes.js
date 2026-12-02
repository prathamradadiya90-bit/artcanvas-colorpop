const express = require('express');
const validate = require('../../middleware/validate');
const authController = require('../../controllers/user/authController');

const router = express.Router();

router.post(
  '/register',
  validate({
    name: 'required|string|min:2|max:100',
    email: 'required|email',
    password: 'required|string|min:6',
  }),
  authController.register
);

router.post(
  '/login',
  validate({
    email: 'required|email',
    password: 'required|string',
  }),
  authController.login
);

router.post(
  '/google',
  validate({
    id_token: 'required|string',
  }),
  authController.googleSignIn
);

router.post(
  '/firebase',
  validate({
    id_token: 'required|string',
  }),
  authController.googleSignIn
);

module.exports = router;
