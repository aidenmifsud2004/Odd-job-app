import type { Category } from './types';

/**
 * Initial categories. In the shared beta these live in the `categories` table
 * so they can be renamed, extended or disabled without an app update.
 */
export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'moving', name: 'Moving and lifting', icon: 'cube-outline', enabled: true, sortOrder: 1 },
  { id: 'assembly', name: 'Furniture assembly', icon: 'construct-outline', enabled: true, sortOrder: 2 },
  { id: 'errands', name: 'Everyday errands', icon: 'bag-handle-outline', enabled: true, sortOrder: 3 },
  { id: 'events', name: 'Events', icon: 'sparkles-outline', enabled: true, sortOrder: 4 },
  { id: 'technology', name: 'Technology', icon: 'hardware-chip-outline', enabled: true, sortOrder: 5 },
  { id: 'photography', name: 'Photography', icon: 'camera-outline', enabled: true, sortOrder: 6 },
  { id: 'creative', name: 'Creative work', icon: 'color-palette-outline', enabled: true, sortOrder: 7 },
  { id: 'digital', name: 'Digital assistance', icon: 'laptop-outline', enabled: true, sortOrder: 8 },
  { id: 'organisation', name: 'Organisation', icon: 'file-tray-stacked-outline', enabled: true, sortOrder: 9 },
  { id: 'gaming', name: 'Gaming and hobbies', icon: 'game-controller-outline', enabled: true, sortOrder: 10 },
  { id: 'gardening', name: 'Gardening', icon: 'leaf-outline', enabled: true, sortOrder: 11 },
  { id: 'other', name: 'Other', icon: 'ellipsis-horizontal-circle-outline', enabled: true, sortOrder: 12 },
];

export function categoryName(categories: Category[], id: string | null | undefined): string {
  return categories.find((c) => c.id === id)?.name ?? DEFAULT_CATEGORIES.find((c) => c.id === id)?.name ?? 'Other';
}

export function categoryIcon(categories: Category[], id: string | null | undefined): string {
  return categories.find((c) => c.id === id)?.icon ?? DEFAULT_CATEGORIES.find((c) => c.id === id)?.icon ?? 'ellipsis-horizontal-circle-outline';
}
