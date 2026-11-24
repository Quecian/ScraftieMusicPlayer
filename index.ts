import TrackPlayer from 'react-native-track-player';

import { PlaybackService } from './src/services/playback-service';

// Register the background playback service at the true entry point.
// This must live here — not in a route file — because Expo Router loads
// routes lazily, and when Android starts the playback service headlessly
// (app backgrounded or swiped away) no route is ever imported, so a
// registration inside _layout.tsx would never run in that context.
TrackPlayer.registerPlaybackService(() => PlaybackService);

import 'expo-router/entry';
