const express = require('express');
const { optionalAuth } = require('../../middleware/auth');
const homeController = require('../../controllers/user/homeController');

const router = express.Router();

router.get('/timestamp', homeController.getCatalogTimestamp);
router.get('/', optionalAuth, homeController.getHomeFeed);

module.exports = router;
