import { useMemo, useState } from 'react';
import { Bookmark, Search, X } from 'lucide-react';
import type { DocPage, MajorInfo } from '../types/content';

interface CourseCatalogProps {
  courses: DocPage[];
  majors: Record<string, MajorInfo>;
  bookmarks: Set<string>;
  onOpenDoc: (path: string) => void;
}

const CATEGORIES = ['全部', '基础课程', '专业课程', '公共课程', '毕业相关'];
const SEMESTER_ORDER = [
  '大一上', '大一下', '大一上暑假', '大一下暑假',
  '大二上', '大二下', '大二上暑假', '大二下暑假',
  '大三上', '大三下', '大三上暑假', '大三下暑假',
  '大四上', '大四下', '大四上暑假', '大四下暑假',
  '未注明',
];

export function CourseCatalog({ courses, majors, bookmarks, onOpenDoc }: CourseCatalogProps) {
  const [query, setQuery] = useState('');
  const [selectedCollege, setSelectedCollege] = useState('全部');
  const [selectedMajor, setSelectedMajor] = useState('全部');
  const [selectedCategory, setSelectedCategory] = useState('全部');
  const [selectedSemester, setSelectedSemester] = useState('全部');
  const [selectedRequirement, setSelectedRequirement] = useState('全部');

  const colleges = useMemo(() => {
    const list = Array.from(new Set(Object.values(majors).map((m) => m.college)));
    return ['全部', ...list];
  }, [majors]);

  const majorOptions = useMemo(() => {
    const entries = Object.entries(majors).filter(
      ([, info]) => selectedCollege === '全部' || info.college === selectedCollege
    );
    return entries;
  }, [majors, selectedCollege]);

  const semesters = useMemo(() => {
    const set = new Set<string>();
    for (const c of courses) {
      for (const o of c.offerings || []) {
        if (o.semester) set.add(o.semester);
      }
    }
    return [
      '全部',
      ...Array.from(set).sort(
        (a, b) =>
          (SEMESTER_ORDER.indexOf(a) === -1 ? 999 : SEMESTER_ORDER.indexOf(a)) -
          (SEMESTER_ORDER.indexOf(b) === -1 ? 999 : SEMESTER_ORDER.indexOf(b))
      ),
    ];
  }, [courses]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return courses.filter((course) => {
      if (selectedCategory !== '全部' && course.category !== selectedCategory) return false;
      const offerings = course.offerings || [];

      if (selectedCollege !== '全部') {
        const collegeMajors = new Set(
          Object.entries(majors)
            .filter(([, info]) => info.college === selectedCollege)
            .map(([code]) => code)
        );
        if (!offerings.some((o) => collegeMajors.has(o.major) || o.major === '通用')) return false;
      }

      if (selectedMajor !== '全部') {
        if (!offerings.some((o) => o.major === selectedMajor)) return false;
      }

      if (selectedSemester !== '全部') {
        if (!offerings.some((o) => o.semester === selectedSemester)) return false;
      }

      if (selectedRequirement !== '全部') {
        if (!offerings.some((o) => o.requirement.includes(selectedRequirement))) return false;
      }

      if (q) {
        const hay = [
          course.title,
          course.category || '',
          course.excerpt,
          ...offerings.map((o) => `${o.major} ${o.semester} ${o.requirement} ${majors[o.major]?.name || ''}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    courses,
    majors,
    query,
    selectedCategory,
    selectedCollege,
    selectedMajor,
    selectedSemester,
    selectedRequirement,
  ]);

  const hasFilters =
    query.trim() !== '' ||
    selectedCollege !== '全部' ||
    selectedMajor !== '全部' ||
    selectedCategory !== '全部' ||
    selectedSemester !== '全部' ||
    selectedRequirement !== '全部';

  function resetFilters() {
    setQuery('');
    setSelectedCollege('全部');
    setSelectedMajor('全部');
    setSelectedCategory('全部');
    setSelectedSemester('全部');
    setSelectedRequirement('全部');
  }

  return (
    <div className="page-container">
      <header className="editorial-header">
        <div className="editorial-kicker">NBU ICICLES · 课程索引</div>
        <h1 className="editorial-title">本科生课程攻略</h1>
        <p className="editorial-desc">
          收录宁波大学 {courses.length} 门本科课程的选课建议、授课教师评价、考试回忆与复习资料。支持按学院、专业、学期与修读性质快速检索。
        </p>
      </header>

      <section className="filter-panel" aria-label="课程筛选">
        <div className="filter-search-row">
          <div className="filter-input-wrap">
            <Search size={15} className="filter-input-icon" />
            <input
              type="search"
              className="filter-input"
              placeholder="筛选课程名称、专业、方向或关键词…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <select
            className="filter-select"
            aria-label="按学院筛选"
            value={selectedCollege}
            onChange={(e) => {
              setSelectedCollege(e.target.value);
              setSelectedMajor('全部');
            }}
          >
            {colleges.map((c) => (
              <option key={c} value={c}>
                {c === '全部' ? '所有学院' : c}
              </option>
            ))}
          </select>

          <select
            className="filter-select"
            aria-label="按专业筛选"
            value={selectedMajor}
            onChange={(e) => setSelectedMajor(e.target.value)}
          >
            <option value="全部">所有专业</option>
            {majorOptions.map(([code, info]) => (
              <option key={code} value={code}>
                {code} · {info.name}
              </option>
            ))}
            <option value="通用">通用课程</option>
          </select>

          <select
            className="filter-select"
            aria-label="按学期筛选"
            value={selectedSemester}
            onChange={(e) => setSelectedSemester(e.target.value)}
          >
            {semesters.map((sem) => (
              <option key={sem} value={sem}>
                {sem === '全部' ? '所有学期' : sem}
              </option>
            ))}
          </select>

          <select
            className="filter-select"
            aria-label="按修读性质筛选"
            value={selectedRequirement}
            onChange={(e) => setSelectedRequirement(e.target.value)}
          >
            <option value="全部">全部性质</option>
            <option value="必修">必修</option>
            <option value="选修">选修</option>
          </select>
        </div>

        <div className="chip-row">
          <span className="chip-label">分类</span>
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`filter-chip${selectedCategory === cat ? ' is-active' : ''}`}
              onClick={() => setSelectedCategory(cat)}
            >
              {cat}
            </button>
          ))}
          {hasFilters && (
            <button type="button" className="filter-chip" onClick={resetFilters}>
              <X size={12} style={{ verticalAlign: '-1px', marginRight: 3 }} />
              重置筛选
            </button>
          )}
        </div>
      </section>

      <div className="catalog-meta-bar">
        <span>共匹配 {filtered.length} 门课程</span>
        <span>点击卡片进入沉浸式阅读</span>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">未找到符合条件的课程，可尝试放宽筛选条件。</div>
      ) : (
        <div className="course-grid">
          {filtered.map((course) => {
            const offerings = course.offerings || [];
            const isBookmarked = bookmarks.has(course.path);
            return (
              <button
                key={course.path}
                type="button"
                className="course-card"
                onClick={() => onOpenDoc(course.path)}
              >
                <div className="course-card-top">
                  <h2 className="course-card-title">{course.title}</h2>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {isBookmarked && <Bookmark size={14} color="var(--accent)" fill="var(--accent)" />}
                    {course.category && <span className="course-category-tag">{course.category}</span>}
                  </div>
                </div>

                <div className="course-offerings-line">
                  {offerings.slice(0, 4).map((o, idx) => (
                    <span
                      key={`${o.major}-${o.semester}-${idx}`}
                      className={`offering-pill${o.requirement.includes('必修') ? ' offering-pill--req' : ''}`}
                    >
                      {o.major} · {o.semester}
                      {o.requirement ? ` · ${o.requirement}` : ''}
                      {o.credits ? ` · ${o.credits}学分` : ''}
                    </span>
                  ))}
                  {offerings.length > 4 && (
                    <span className="offering-pill">+{offerings.length - 4} 条</span>
                  )}
                </div>

                {course.excerpt && <p className="course-card-excerpt">{course.excerpt}</p>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
