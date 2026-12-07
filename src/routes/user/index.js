const express = require('express');
const authRoutes = require('./authRoutes');
const homeRoutes = require('./homeRoutes');
const drawingRoutes = require('./drawingRoutes');
const libraryRoutes = require('./libraryRoutes');
const profileRoutes = require('./profileRoutes');
const subscriptionRoutes = require('./subscriptionRoutes');
const postRoutes = require('./postRoutes');
const favoriteRoutes = require('./favoriteRoutes');
const notificationRoutes = require('./notificationRoutes');
const followRoutes = require('./followRoutes');
const deviceRoutes = require('./deviceRoutes');
const drawingController = require('../../controllers/user/drawingController');

const router = express.Router();

router.use('/auth', authRoutes);
router.use('/home', homeRoutes);
router.get('/categories', drawingController.listCategories);
router.use('/drawings', drawingRoutes);
router.use('/library', libraryRoutes);
router.use('/profile', profileRoutes);
router.use('/subscription', subscriptionRoutes);
router.use('/posts', postRoutes);
router.use('/favorites', favoriteRoutes);
router.use('/notifications', notificationRoutes);
router.use('/users', followRoutes);
router.use('/devices', deviceRoutes);

module.exports = router;
