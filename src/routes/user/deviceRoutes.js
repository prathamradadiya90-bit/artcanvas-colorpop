const express = require('express');
const { authenticate } = require('../../middleware/auth');
const deviceController = require('../../controllers/user/deviceController');

const router = express.Router();

router.use(authenticate);
router.post('/', deviceController.registerDevice);
router.delete('/', deviceController.unregisterDevice);

module.exports = router;
