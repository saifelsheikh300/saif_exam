/**
 * Saif Exam — Module 01: Main Dashboard Controller
 * 100% live Supabase data — zero hardcoded metrics.
 */
import { mountShell } from '../components/shell.js';
import { emptyStateHtml, skeletonCardsHtml } from '../components/ui.js';
import { renderBarChart, renderLineChart, renderProgressRing } from '../components/charts.js';
import { fetchDashboardData } from '../services/analytics-service.js';
import { escapeHtml } from '../utils/dom.js';
import { formatDate, formatDurationMinutes, formatPct, labelOf, STUDY_STATUS_LABELS, EXAM_STATUS_LABELS } from '../utils/format.js';

const shell = await mountShell({ activePage: 'dashboard', pageTitle: 'لوحة التحكم' });
if (!shell) throw new Error('Redirecting to login');

const root = shell.root;
root.innerHTML = `
  <div class="page-header">
    <div>
      <h1 class="page-title">مرحباً، ${escapeHtml(shell.profile?.display_name || 'سيف')} 👋</h1>
      <p class="page-subtitle">ملخص حقيقي لتقدمك الدراسي وأدائك في الامتحانات ومهام اليوم — متصل مباشرةً بقاعدة البيانات.</p>
    </div>
    <div class="page-actions">
      <a href="exam-factory.html" class="btn btn-primary">توليد امتحان جديد</a>
      <a href="library.html?upload=1" class="btn btn-secondary">رفع مصدر دراسي</a>
    </div>
  </div>
  ${skeletonCardsHtml(4)}
  <div class="grid grid-12 mt-3">
    <div class="card col-span-8 skeleton" style="height:260px"></div>
    <div class="card col-span-4 skeleton" style="height:260px"></div>
  </div>
`;

try {
  const data = await fetchDashboardData();
  const { kpis } = data;

  const trendData = [...data.gradedAttempts]
    .slice(0, 10)
    .reverse()
    .map((a) => ({ label: (a.exams?.title || 'امتحان').slice(0, 10), value: Number(a.percentage) || 0 }));

  root.innerHTML = `
    <div class="page-header animate-in">
      <div>
        <h1 class="page-title">لوحة التحكم التعليمية</h1>
        <p class="page-subtitle">بيانات فورية من قاعدة بيانات Supabase — جميع الإحصائيات حقيقية بنسبة 100%.</p>
      </div>
      <div class="page-actions">
        <a href="exam-factory.html" class="btn btn-primary">+ توليد امتحان</a>
        <a href="lectures.html?new=1" class="btn btn-secondary">+ إضافة محاضرة</a>
      </div>
    </div>

    <!-- Quick Actions -->
    <div class="quick-actions animate-in stagger-1">
      <a class="quick-action-btn" href="exam-factory.html">
        <span class="quick-action-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg></span>
        <span>ابدأ امتحاناً</span>
      </a>
      <a class="quick-action-btn" href="exam-factory.html?mode=generate">
        <span class="quick-action-icon" style="color:var(--accent-purple);background:var(--purple-soft)"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z"/></svg></span>
        <span>توليد بالذكاء الاصطناعي</span>
      </a>
      <a class="quick-action-btn" href="library.html?upload=1">
        <span class="quick-action-icon" style="color:var(--success);background:var(--success-soft)"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg></span>
        <span>رفع مصدر دراسي</span>
      </a>
      <a class="quick-action-btn" href="lectures.html?new=1">
        <span class="quick-action-icon" style="color:var(--warning);background:var(--warning-soft)"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg></span>
        <span>إضافة محاضرة</span>
      </a>
      <a class="quick-action-btn" href="mistake-bank.html">
        <span class="quick-action-icon" style="color:var(--error);background:var(--error-soft)"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg></span>
        <span>مراجعة الأخطاء</span>
      </a>
      <a class="quick-action-btn" href="analytics.html">
        <span class="quick-action-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg></span>
        <span>تحليل الأداء</span>
      </a>
    </div>

    <!-- KPI Cards -->
    <div class="kpi-grid animate-in stagger-2">
      <div class="kpi-card" style="--kpi-color:#438CE8">
        <div class="kpi-top">
          <span class="kpi-label">نسبة إتمام الدراسة</span>
          <span class="kpi-icon"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg></span>
        </div>
        <div class="kpi-value">${kpis.completionPct}%</div>
        <div class="kpi-foot">${kpis.completedLectures} من ${kpis.totalLectures} محاضرة مكتملة • ${kpis.backlogCount} تراكمات</div>
      </div>

      <div class="kpi-card" style="--kpi-color:#22C55E">
        <div class="kpi-top">
          <span class="kpi-label">المتوسط الأكاديمي العام</span>
          <span class="kpi-icon" style="background:var(--success-soft);color:var(--success)"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg></span>
        </div>
        <div class="kpi-value">${kpis.gradedCount ? `${kpis.overallAvg}%` : '—'}</div>
        <div class="kpi-foot">${kpis.gradedCount} امتحان مصحّح حتى الآن</div>
      </div>

      <div class="kpi-card" style="--kpi-color:#8B5CF6">
        <div class="kpi-top">
          <span class="kpi-label">الامتحانات المعلقة</span>
          <span class="kpi-icon" style="background:var(--purple-soft);color:#C4B5FD"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg></span>
        </div>
        <div class="kpi-value">${kpis.pendingExamsCount}</div>
        <div class="kpi-foot">${data.completedExams.length} امتحان مكتمل</div>
      </div>

      <div class="kpi-card" style="--kpi-color:#F59E0B">
        <div class="kpi-top">
          <span class="kpi-label">الأخطاء المفتوحة للمراجعة</span>
          <span class="kpi-icon" style="background:var(--warning-soft);color:var(--warning)"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg></span>
        </div>
        <div class="kpi-value">${kpis.openMistakesCount}</div>
        <div class="kpi-foot">مذاكرة الأسبوع: ${formatDurationMinutes(kpis.weeklyMinutes)}</div>
      </div>
    </div>

    <!-- Main Charts Row -->
    <div class="grid grid-12 animate-in stagger-3">
      <div class="card col-span-7">
        <div class="card-header">
          <h2 class="card-title">الأداء حسب المادة</h2>
          <a href="analytics.html" class="text-xs text-primary-accent">التفاصيل الكاملة</a>
        </div>
        <div class="chart-box" id="chart-subjects"></div>
      </div>

      <div class="card col-span-5">
        <div class="card-header">
          <h2 class="card-title">تطور الدرجات الأخيرة</h2>
          <span class="badge badge-blue">آخر ${trendData.length} محاولات</span>
        </div>
        <div class="chart-box" id="chart-trend"></div>
      </div>

      <!-- Today's Study Activities -->
      <div class="card col-span-6">
        <div class="card-header">
          <h2 class="card-title">أنشطة اليوم المجدولة</h2>
          <a href="scheduler.html" class="text-xs text-primary-accent">فتح الجدول</a>
        </div>
        ${data.scheduleToday.length ? `
          <div class="mini-list">
            ${data.scheduleToday.map((item) => `
              <div class="mini-list-item">
                <div class="flex items-center gap-2">
                  <span class="subject-dot" style="background:${escapeHtml(item.subjects?.color || '#438CE8')}"></span>
                  <div>
                    <div class="font-semibold text-sm">${escapeHtml(item.title)}</div>
                    <div class="text-xs text-muted">${escapeHtml(item.subjects?.name_ar || 'عام')} • ${item.work_category === 'backlog' ? 'تراكمي' : 'جديد'} • ${escapeHtml(item.start_time?.slice(0, 5) || 'مرن')}</div>
                  </div>
                </div>
                <span class="badge ${item.status === 'completed' ? 'badge-success' : 'badge-muted'}">${item.status === 'completed' ? 'مكتمل' : 'مجدول'}</span>
              </div>
            `).join('')}
          </div>
        ` : emptyStateHtml({ icon: 'book', title: 'لا توجد أنشطة مجدولة اليوم', message: 'أضف محاضراتك أو مراجعاتك اليومية من جدول المذاكرة لتظهر هنا تلقائياً.', actionHtml: '<a href="scheduler.html" class="btn btn-secondary btn-sm">إضافة مهمة اليوم</a>' })}
      </div>

      <!-- Pending & Recent Exams -->
      <div class="card col-span-6">
        <div class="card-header">
          <h2 class="card-title">الامتحانات المعلقة والحديثة</h2>
          <a href="exam-factory.html" class="text-xs text-primary-accent">كل الامتحانات</a>
        </div>
        ${data.exams.length ? `
          <div class="mini-list">
            ${data.exams.slice(0, 5).map((ex) => {
              const st = EXAM_STATUS_LABELS[ex.status] || { ar: ex.status, badge: 'badge-muted' };
              return `
                <a href="${ex.status === 'graded' ? `exam-factory.html?exam=${ex.id}` : `exam-player.html?exam=${ex.id}`}" class="mini-list-item">
                  <div>
                    <div class="font-semibold text-sm">${escapeHtml(ex.title)}</div>
                    <div class="text-xs text-muted">${escapeHtml(ex.subjects?.name_ar || 'عام')} • ${ex.question_count} سؤال • ${ex.total_marks} درجة</div>
                  </div>
                  <span class="badge ${st.badge}">${escapeHtml(st.ar)}</span>
                </a>
              `;
            }).join('')}
          </div>
        ` : emptyStateHtml({ icon: 'sparkles', title: 'لم يتم إنشاء امتحانات بعد', message: 'ابدأ بإضافة محاضرات ومصادر معتمدة ثم ولّد أول امتحان لك.', actionHtml: '<a href="exam-factory.html" class="btn btn-primary btn-sm">إنشاء أول امتحان</a>' })}
      </div>

      <!-- Recent Lectures + Monthly Ring -->
      <div class="card col-span-4">
        <div class="card-header"><h2 class="card-title">التقدم الشهري والأسبوعي</h2></div>
        <div class="flex items-center justify-around" style="padding:1rem 0">
          ${renderProgressRing(kpis.completionPct, 118, '#438CE8', 'الإتمام')}
          <div class="flex flex-col gap-2">
            <div>
              <div class="text-xs text-muted">ساعات الأسبوع</div>
              <div class="font-bold text-lg num-tabular">${(kpis.weeklyMinutes / 60).toFixed(1)} س</div>
            </div>
            <div>
              <div class="text-xs text-muted">ساعات الشهر</div>
              <div class="font-bold text-lg num-tabular">${(kpis.monthlyMinutes / 60).toFixed(1)} س</div>
            </div>
          </div>
        </div>
      </div>

      <div class="card col-span-4">
        <div class="card-header">
          <h2 class="card-title">آخر المحاضرات المدروسة</h2>
          <a href="lectures.html" class="text-xs text-primary-accent">الكل</a>
        </div>
        ${data.recentLectures.length ? `
          <div class="mini-list">
            ${data.recentLectures.slice(0, 4).map((l) => {
              const st = STUDY_STATUS_LABELS[l.study_status] || { ar: l.study_status, badge: 'badge-muted' };
              return `
                <div class="mini-list-item">
                  <div class="truncate">
                    <div class="font-semibold text-sm truncate">${escapeHtml(l.title)}</div>
                    <div class="text-xs text-muted">${l.work_category === 'backlog' ? 'تراكمات' : 'جديد'} • ${formatDate(l.last_studied_at || l.release_date)}</div>
                  </div>
                  <span class="badge ${st.badge}">${escapeHtml(st.ar)}</span>
                </div>
              `;
            }).join('')}
          </div>
        ` : `<div class="text-sm text-muted" style="padding:1rem 0">لا توجد محاضرات مضافة حتى الآن.</div>`}
      </div>

      <div class="card col-span-4">
        <div class="card-header">
          <h2 class="card-title">أضعف المواضيع والأخطاء المتكررة</h2>
          <a href="mistake-bank.html" class="text-xs text-primary-accent">بنك الأخطاء</a>
        </div>
        ${(data.weakTopics.length || data.repeatedMistakes.length) ? `
          <div class="mini-list">
            ${data.weakTopics.slice(0, 3).map((t) => `
              <div class="mini-list-item">
                <div class="truncate">
                  <div class="font-semibold text-sm truncate">${escapeHtml(t.topic)}</div>
                  <div class="text-xs text-muted">${escapeHtml(t.subjects?.name_ar || '')}</div>
                </div>
                <span class="badge badge-error">${formatPct(t.accuracy_percentage)}</span>
              </div>
            `).join('')}
            ${data.repeatedMistakes.slice(0, 2).map((m) => `
              <div class="mini-list-item">
                <div class="truncate">
                  <div class="font-semibold text-sm truncate">${escapeHtml((m.question_snapshot || 'خطأ محفوظ').slice(0, 42))}</div>
                  <div class="text-xs text-muted">تكرر ${m.repeat_count} مرة</div>
                </div>
                <span class="badge badge-warning">مراجعة</span>
              </div>
            `).join('')}
          </div>
        ` : `<div class="text-sm text-muted" style="padding:1rem 0">لا توجد نقاط ضعف أو أخطاء مسجلة بعد. ستظهر تلقائياً بعد تسليم أول امتحان.</div>`}
      </div>

      <!-- Recent Exam Results -->
      <div class="card col-span-12">
        <div class="card-header">
          <h2 class="card-title">أحدث نتائج الامتحانات المصححة</h2>
          <a href="analytics.html" class="text-xs text-primary-accent">عرض السجل</a>
        </div>
        ${data.gradedAttempts.length ? `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr><th>الامتحان</th><th>المادة</th><th>الدرجة</th><th>النسبة</th><th>تاريخ التسليم</th><th>إجراء</th></tr>
              </thead>
              <tbody>
                ${data.gradedAttempts.slice(0, 6).map((a) => `
                  <tr>
                    <td class="font-semibold">${escapeHtml(a.exams?.title || 'امتحان')}</td>
                    <td>${escapeHtml(a.exams?.subjects?.name_ar || '—')}</td>
                    <td class="num-tabular">${a.total_score ?? 0} / ${a.max_score ?? 0}</td>
                    <td><span class="badge ${Number(a.percentage) >= 75 ? 'badge-success' : Number(a.percentage) >= 50 ? 'badge-warning' : 'badge-error'}">${formatPct(a.percentage)}</span></td>
                    <td class="text-secondary text-xs">${formatDate(a.submitted_at, true)}</td>
                    <td><a href="exam-results.html?attempt=${a.id}" class="btn btn-secondary btn-sm">عرض التصحيح</a></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div class="text-sm text-muted" style="padding:1rem 0">لا توجد نتائج امتحانات مصححة بعد.</div>`}
      </div>
    </div>
  `;

  const subjectChartData = data.subjectPerformance.map((s) => ({
    label: s.label,
    value: s.hasExams ? s.value : (s.lectures ? Math.round((s.done / s.lectures) * 100) : 0),
    color: s.color || '#438CE8',
  }));
  const hasAnySubjectVal = subjectChartData.some((d) => d.value > 0);
  renderBarChart(
    document.getElementById('chart-subjects'),
    hasAnySubjectVal ? subjectChartData : [],
    { emptyText: 'ابدأ بإضافة المحاضرات أو حل الامتحانات ليظهر تحليل الأداء حسب المادة هنا.' }
  );
  renderLineChart(document.getElementById('chart-trend'), trendData);
} catch (err) {
  root.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message || 'تعذر تحميل بيانات لوحة التحكم.')}</div>`;
}
