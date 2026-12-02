const express = require('express');
const { authenticate } = require('../../middleware/auth');
const favoriteController = require('../../controllers/user/favoriteController');

const router = express.Router();

router.use(authenticate);
router.get('/', favoriteController.getFavorites);
router.post('/', favoriteController.addFavorite);
router.post('/toggle', favoriteController.toggleFavorite);

module.exports = router;
