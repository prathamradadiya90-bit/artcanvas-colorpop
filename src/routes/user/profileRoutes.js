const express = require('express');
const { authenticate } = require('../../middleware/auth');
const upload = require('../../middleware/upload');
const profileController = require('../../controllers/user/profileController');
const postController = require('../../controllers/user/postController');

const router = express.Router();

router.use(authenticate);
router.get('/', profileController.getProfile);
router.get('/inspirations', postController.listMyInspirations);
router.get('/check-username', profileController.checkUsername);
router.put('/', upload.single('avatar'), profileController.updateProfile);
router.patch('/', upload.single('avatar'), profileController.updateProfile);

module.exports = router;
