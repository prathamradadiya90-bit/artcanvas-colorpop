const express = require('express');
const validate = require('../../middleware/validate');
const authController = require('../../controllers/user/authController');

const router = express.Router();

router.post(
  '/google',
  validate({
    id_token: 'required|string',
  }),
  authController.googleSignIn
);

module.exports = router;
