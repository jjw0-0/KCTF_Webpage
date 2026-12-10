// Checked
import { prisma } from '@/lib/prisma';
import { getActiveCtfId } from '@/lib/ctf-season';
import { Category, defaultCategories } from '@/lib/platform-data';

export { getActiveCtfId };

function getFallbackCategories(): Category[] {
  return defaultCategories.map(({ id, name, description, color, order, visible }) => ({
    id, name, description, color, order, visible,
  }));
}

function toCategory(category: {
  id: string;
  name: string;
  internalValue: string | null;
  description: string;
  accentColor: string;
  sortOrder: number;
  isVisible: boolean;
}): Category {
  return {
    id: category.id,
    name: category.name,
    internalValue: category.internalValue ?? undefined,
    description: category.description,
    color: category.accentColor,
    order: category.sortOrder,
    visible: category.isVisible,
  };
}

export async function getCategories(options: { fallback?: boolean; ctfId?: string } = {}): Promise<Category[]> {
  try {
    const ctfId = options.ctfId ?? await getActiveCtfId();
    const categories = await prisma.category.findMany({
      where: { ctfId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });

    if (categories.length > 0) return categories.map(toCategory);
    return options.fallback === false ? [] : getFallbackCategories();
  } catch (error) {
    if (options.fallback === false) throw error;
    console.error('Unable to load categories from PostgreSQL; using defaults.', error);
    return getFallbackCategories();
  }
}

export async function resolveLegacyCategoryId(slug: string): Promise<string | null> {
  const category = await prisma.category.findFirst({
    where: { ctfId: await getActiveCtfId(), legacySlug: slug },
    select: { id: true },
  });
  return category?.id ?? null;
}

