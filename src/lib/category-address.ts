export function getCategoryAddressValue(category: { id: string; internalValue?: string | null }): string {
  return category.internalValue || category.id;
}

export function getCategoryHref(category: { id: string; internalValue?: string | null }): string {
  return `/challenges?${new URLSearchParams({ category: getCategoryAddressValue(category) })}`;
}
