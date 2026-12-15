import { notFound } from 'next/navigation';
import { TimerPreview } from './timer-preview';
import '../student-home.css';

export default async function TimerPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  if (process.env.NODE_ENV !== 'development') notFound();
  const checkIn = (await searchParams).mode === 'check-in';
  return (
    <main className="student-app">
      <div className="student-challenges-refresh">
        <TimerPreview checkIn={checkIn} />
      </div>
    </main>
  );
}
