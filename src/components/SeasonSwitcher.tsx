// Checked
'use client';

import { useRouter } from 'next/navigation';
import SelectControl from '@/components/SelectControl';

export type SeasonOption = {
  id: string;
  name: string;
  isActive: boolean;
};

export default function SeasonSwitcher({
  seasons,
  activeId,
}: {
  seasons: SeasonOption[];
  activeId: string;
}) {
  const router = useRouter();
  if (seasons.length === 0) return null;

  const options = [
    ...seasons.map((s) => ({ value: s.id, label: s.name })),
    { value: '__archive__', label: '전체 아카이브 →' },
  ];

  return (
    <div className="header-season-switcher">
      <SelectControl
        ariaLabel="CTF 시즌 선택"
        value={activeId}
        options={options}
        onChange={(value) => {
          if (value === '__archive__') {
            router.push('/archive');
          } else if (value === activeId) {
            router.push('/challenges');
          } else {
            router.push(`/archive/${encodeURIComponent(value)}`);
          }
        }}
      />
    </div>
  );
}
