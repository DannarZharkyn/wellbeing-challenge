import { Logo } from '../ui';

/** One grey block standing in for content that is still loading. Numbers are pixels. */
export function Skeleton({
  width = '100%',
  height,
  radius = 8,
}: {
  width?: number | string;
  height: number;
  radius?: number;
}) {
  return <span className="skeleton" style={{ width, height, borderRadius: radius }} />;
}

/** The student app's frame, with blocks placed where the Home content appears. */
export function StudentSkeleton() {
  return (
    <main className="student-app student-home-shell student-skeleton" aria-busy="true">
      <span className="sr-only" role="status">
        Loading your experience…
      </span>
      <header className="student-header">
        <Logo />
        <Skeleton width={40} height={40} radius={20} />
      </header>
      <div className="student-page" aria-hidden="true">
        <div className="skeleton-hero">
          <div>
            <Skeleton width="65%" height={16} />
            <Skeleton height={34} />
            <Skeleton width="75%" height={34} />
          </div>
          <Skeleton height={245} radius={18} />
        </div>
        <div className="skeleton-pair">
          <Skeleton height={141} radius={18} />
          <Skeleton height={141} radius={18} />
        </div>
        <Skeleton height={109} radius={18} />
      </div>
      <div className="mobile-nav" aria-hidden="true">
        {[0, 1, 2, 3].map((item) => (
          <Skeleton key={item} width={34} height={30} />
        ))}
      </div>
    </main>
  );
}

export function CompetitionCardsSkeleton() {
  return (
    <div className="admin-competition-cards" aria-hidden="true">
      {[0, 1, 2].map((card) => (
        <article key={card} className="skeleton-card">
          <Skeleton width={64} height={28} radius={14} />
          <Skeleton width="85%" height={22} />
          <Skeleton width="65%" height={14} />
          <Skeleton width="40%" height={14} />
        </article>
      ))}
    </div>
  );
}

/** The admin dashboard's frame, with blocks placed where the Main Panel content appears. */
export function AdminSkeleton() {
  return (
    <main className="admin-app admin-skeleton" aria-busy="true">
      <span className="sr-only" role="status">
        Checking administrator access…
      </span>
      <aside className="admin-sidebar">
        <Logo />
        <nav aria-hidden="true">
          {[0, 1, 2].map((item) => (
            <button key={item} disabled>
              <Skeleton width="70%" height={16} />
            </button>
          ))}
        </nav>
      </aside>
      <section className="admin-main" aria-hidden="true">
        <div className="admin-content">
          <div className="admin-heading">
            <Skeleton width={160} height={44} />
          </div>
          <Skeleton height={128} />
          <div className="list-heading">
            <Skeleton width={200} height={30} />
          </div>
          <CompetitionCardsSkeleton />
        </div>
      </section>
    </main>
  );
}
