import { Movie, MovieDetails } from '../types';

export const MOVIE_CATEGORIES = [
  { id: 'english-movies2', name: 'أفلام أجنبية', icon: 'Globe' },
  { id: 'arabic-movies8', name: 'أفلام عربية', icon: 'Flame' },
  { id: 'turkish-movies', name: 'أفلام تركية', icon: 'Tv' },
  { id: 'indian-movies1', name: 'أفلام هندية', icon: 'Sparkles' },
  { id: 'asian-movies', name: 'أفلام آسيوية', icon: 'Compass' },
  { id: 'anime-movies1', name: 'أفلام أنمي', icon: 'Film' },
  { id: 'online-movies3', name: 'أحدث الأفلام', icon: 'Zap' },
  { id: 'masrahiyat', name: 'مسرحيات', icon: 'Smile' }
];

export async function fetchMoviesList(category = 'english-movies2', page = 1): Promise<Movie[]> {
  try {
    const res = await fetch(`/api/movies/list?cat=${encodeURIComponent(category)}&page=${page}`);
    if (!res.ok) return [];
    const text = await res.text();
    if (text.startsWith('<')) {
      console.warn('Received HTML instead of JSON for movies list');
      return [];
    }
    const data = JSON.parse(text);
    return data.movies || [];
  } catch (error) {
    console.warn('Could not parse movies list:', error);
    return [];
  }
}

export async function fetchMovieDetails(vid: string): Promise<MovieDetails | null> {
  try {
    const res = await fetch(`/api/movies/details?vid=${encodeURIComponent(vid)}`);
    if (!res.ok) return null;
    const text = await res.text();
    if (text.startsWith('<')) {
      console.warn('Received HTML instead of JSON for movie details');
      return null;
    }
    const data = JSON.parse(text);
    return data.movie || null;
  } catch (error) {
    console.warn('Could not parse movie details:', error);
    return null;
  }
}

export async function searchMovies(query: string): Promise<Movie[]> {
  if (!query.trim()) return [];
  try {
    const res = await fetch(`/api/movies/search?q=${encodeURIComponent(query.trim())}`);
    if (!res.ok) return [];
    const text = await res.text();
    if (text.startsWith('<')) {
      console.warn('Received HTML instead of JSON for search movies');
      return [];
    }
    const data = JSON.parse(text);
    return data.results || [];
  } catch (error) {
    console.warn('Could not parse movie search results:', error);
    return [];
  }
}
