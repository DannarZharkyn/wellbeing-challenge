import { notFound } from 'next/navigation';
import { ReportPreview } from './report-preview';

export default function ReportPreviewPage() {
  if (process.env.NODE_ENV !== 'development') notFound();
  return <ReportPreview />;
}
