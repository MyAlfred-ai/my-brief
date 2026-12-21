/**
 * Transport de la fenêtre « Quoi de neuf » des nouveautés majeures
 * (services/api/routes/featureNews.js). Aucune décision ici.
 */
import { get, post } from './apiClient.js';

/** @returns {Promise<{ok: boolean, data?: {seen: string[], since: string|null, conditions: Record<string, boolean>}}>} */
export function fetchFeatureNews() {
  return get('/feature-news');
}

/** @param {string[]} ids */
export function markFeatureNewsSeen(ids) {
  return post('/feature-news/seen', { ids });
}
