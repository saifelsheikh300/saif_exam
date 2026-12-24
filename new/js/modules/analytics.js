/**
 * Saif Exam — Performance Analytics (Real Database Aggregations)
 */
import { mountShell } from '../components/shell.js';
import { renderBarChart, renderLineChart } from '../components/charts.js';
import { fetchDashboardData } from '../services/analytics-service.js';
import { escapeHtml } from '../utils/dom.js';
import { formatDate, formatPct, formatTimer, MISTAKE_CATEGORY_LABELS } from '../utils/format.js';

const shell = await mountShell({ activePage: 'analytics', pageTitle: 'تحليلات الأداء' });
if (!shell) throw new Error('Redirecting');
const root = shell.root;

try {
  const data = await fetchDashboardData();
  const { kpis, gradedAttempts, subjectPerformance, weakTopics, mistakes } = data;

  const avgDuration = gradedAttempts.length
    ? Math.round(gradedAttempts.reduce((s, a) => s + (Number(a.time_spent_seconds) || 0), 0) / gradedAttempts.length)
    : 0;

  // Group mistakes by category
  const catMap = {};
  mistakes.forEach((m) => { catMap[m.category] = (catMap[m.category] || 0) + 1; });
  const mistakeChart = Object.entries(catMap).map(([k, v]) => ({ label: MISTAKE_CATEGORY_LABELS[k]?.ar || k, value: v, color: '#F59E0B' }));

  const trend = [...gradedAttempts].slice(0, 12).reverse().map((a) => ({ label: (a.exams?.title || 'امتحان').slice(0, 10), value: Number(a.percentage) || 0 }));

  root.innerHTML = `
    <div class="page-header animate-in">
      <div>
        <h1 class="page-title">تحليلات الأداء والذكاء التعليمي</h1>
        <p class="page-subtitle">كل الأرقام والمنحنيات محسوبة مباشرةً من سجل محاولاتك وأخطائك الفعلية.</p>
      </div>
      <div class="page-actions">
        <a href="exam-factory.html?mode=generate" class="btn btn-primary">توليد امتحان مخصص</a>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card" style="--kpi-color:#438CE8"><span class="kpi-label">المتوسط العام</span><div class="kpi-value">${gradedAttempts.length ? `${kpis.overallAvg}%` : '—'}</div></div>
      <div class="kpi-card" style="--kpi-color:#22C55E"><span class="kpi-label">عدد الامتحانات المصححة</span><div class="kpi-value">${gradedAttempts.length}</div></div>
      <div class="kpi-card" style="--kpi-color:#8B5CF6"><span class="kpi-label">متوسط زمن الامتحان</span><div class="kpi-value" style="font-size:1.35rem">${avgDuration ? formatTimer(avgDuration) : '—'}</div></div>
      <div class="kpi-card" style="--kpi-color:#EF4444"><span class="kpi-label">مواضيع ضعيفة مرصودة</span><div class="kpi-value">${weakTopics.length}</div></div>
    </div>

    <div class="grid grid-12">
      <div class="card col-span-6">
        <div class="card-header"><h3 class="card-title">الأداء حسب المادة</h3></div>
        <div class="chart-box" id="an-subjects"></div>
      </div>
      <div class="card col-span-6">
        <div class="card-header"><h3 class="card-title">اتجاه الدرجات</h3></div>
        <div class="chart-box" id="an-trend"></div>
      </div>
      <div class="card col-span-6">
        <div class="card-header"><h3 class="card-title">توزيع أسباب الأخطاء</h3></div>
        <div class="chart-box" id="an-mistakes"></div>
      </div>
      <div class="card col-span-6">
        <div class="card-header"><h3 class="card-title">أضعف المواضيع (تحتاج مراجعة)</h3></div>
        ${weakTopics.length ? `<div class="mini-list">${weakTopics.map((t) => `
          <div class="mini-list-item">
            <div><div class="font-semibold text-sm">${escapeHtml(t.topic)}</div><div class="text-xs text-muted">${escapeHtml(t.subjects?.name_ar || '')} • ${t.correct_count}/${t.attempts_count}</div></div>
            <span class="badge badge-error">${formatPct(t.accuracy_percentage)}</span>
          </div>
        `).join('')}</div>` : '<p class="text-sm text-muted">لا توجد مواضيع ضعيفة مرصودة حتى الآن.</p>'}
      </div>
      <div class="card col-span-12">
        <div class="card-header"><h3 class="card-title">سجل كل المحاولات المصححة</h3></div>
        ${gradedAttempts.length ? `<div class="table-wrap"><table class="data-table">
          <thead><tr><th>الامتحان</th><th>المادة</th><th>الدرجة</th><th>النسبة</th><th>الزمن</th><th>التاريخ</th><th></th></tr></thead>
          <tbody>${gradedAttempts.map((a) => `
            <tr>
              <td class="font-semibold">${escapeHtml(a.exams?.title || 'امتحان')}</td>
              <td>${escapeHtml(a.exams?.subjects?.name_ar || '—')}</td>
              <td class="num-tabular">${a.total_score}/${a.max_score}</td>
              <td><span class="badge ${Number(a.percentage) >= 75 ? 'badge-success' : Number(a.percentage) >= 50 ? 'badge-warning' : 'badge-error'}">${formatPct(a.percentage)}</span></td>
              <td class="font-mono text-xs">${formatTimer(a.time_spent_seconds || 0)}</td>
              <td class="text-xs text-muted">${formatDate(a.submitted_at, true)}</td>
              <td><a href="exam-results.html?attempt=${a.id}" class="btn btn-secondary btn-sm">التفاصيل</a></td>
            </tr>
          `).join('')}</tbody>
        </table></div>` : '<p class="text-sm text-muted">لا توجد محاولات مصححة بعد.</p>'}
      </div>
    </div>
  `;

  renderBarChart(document.getElementById('an-subjects'), subjectPerformance.filter((s) => s.hasExams), { emptyText: 'لا توجد نتائج امتحانات مرتبطة بالمواد بعد.' });
  renderLineChart(document.getElementById('an-trend'), trend);
  renderBarChart(document.getElementById('an-mistakes'), mistakeChart, { maxVal: Math.max(5, ...mistakeChart.map((x) => x.value)), suffix: '', emptyText: 'لا توجد أخطاء مسجلة حتى الآن.' });
} catch (err) {
  root.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
}
