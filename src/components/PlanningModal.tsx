import React, { useState, useEffect } from 'react';
import { X, Plus, Clock, Calendar, ArrowRight, CheckCircle2 } from 'lucide-react';
import { useLivotion } from '../context/LivotionContext';
import { DomainType } from '../types';
import {
  checkScheduleConflict,
  ScheduleConflictResult,
  getAvailableFreeSlots,
} from '../utils/scheduleConflictDetector';
import { ScheduleConflictNotificationModal } from './ScheduleConflictNotificationModal';
import { DurationPicker } from './DurationPicker';
import { resolveCategoryIcon } from '../utils/categoryIcons';
import { getLocalDateStr } from '../utils/dateUtils';
import { soundEngine } from '../utils/audio';
import confetti from 'canvas-confetti';

interface PlanningModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultTab?: 'daily' | 'weekly' | 'monthly' | 'systematic';
}

export const PlanningModal: React.FC<PlanningModalProps> = ({ isOpen, onClose }) => {
  const {
    addTask,
    categoryPlans,
    updateCategorySchedule,
    selectedCategoryId,
    getDaySchedule,
    setActiveTab,
    timeFormat,
    language,
  } = useLivotion();

  const categories = Object.values(categoryPlans).filter((cat) => cat && cat.id);
  const firstCatId = categories[0]?.id || 'exercise';

  const [taskCategory, setTaskCategory] = useState<string>(firstCatId);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDate, setTaskDate] = useState<string>(() => getLocalDateStr(new Date()));
  const [taskTime, setTaskTime] = useState('08:00 AM');
  const [taskDuration, setTaskDuration] = useState(45);
  const [cadence, setCadence] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [monthlyWeeks, setMonthlyWeeks] = useState<number>(4);
  const [selectedDays, setSelectedDays] = useState<number[]>(() => {
    const d = new Date();
    return [(d.getDay() + 6) % 7 + 1];
  });

  const [scheduleConflict, setScheduleConflict] = useState<ScheduleConflictResult | null>(null);
  const [isConflictModalOpen, setIsConflictModalOpen] = useState(false);
  const [savedSuccessMessage, setSavedSuccessMessage] = useState<string | null>(null);

  // Sync with currently active category & pick next available free slot on open
  useEffect(() => {
    if (!isOpen) return;
    setSavedSuccessMessage(null);
    const now = new Date();
    const todayStr = getLocalDateStr(now);
    setTaskDate(todayStr);
    setCadence('daily');
    setSelectedDays([(now.getDay() + 6) % 7 + 1]);

    if (selectedCategoryId && categoryPlans[selectedCategoryId]) {
      setTaskCategory(selectedCategoryId);
    } else if (!categoryPlans[taskCategory] && categories[0]?.id) {
      setTaskCategory(categories[0].id);
    }

    const slots = getAvailableFreeSlots({
      existingTasks: getDaySchedule(now).tasks,
      dateStr: todayStr,
      proposedDurationMin: Number(taskDuration) || 45,
      timeFormat,
      isAlreadyScopedToDay: true,
    });
    if (slots.length > 0 && slots[0].start) {
      setTaskTime(slots[0].start);
    } else {
      setTaskTime('08:00 AM');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const [y, m, d] = taskDate.split('-').map(Number);
  const selectedDateObj = new Date(y, (m || 1) - 1, d || 1);
  const selectedDow = (selectedDateObj.getDay() + 6) % 7 + 1;
  const dayTasks = getDaySchedule(selectedDateObj).tasks;

  const availableFreeSlots = getAvailableFreeSlots({
    existingTasks: dayTasks,
    dateStr: taskDate,
    proposedDurationMin: Number(taskDuration) || 30,
    timeFormat,
    isAlreadyScopedToDay: true,
  });

  const getDomainType = (catId: string): DomainType => {
    switch (catId) {
      case 'exercise': return 'PHYSICAL_FITNESS';
      case 'chess': return 'CHESS';
      case 'art': return 'OIL_PAINTING';
      case 'music': return 'GUITAR';
      case 'architecture': return 'ARCHITECTURE_DESIGN';
      case 'trading': return 'FOREX_TRADING';
      case 'devotion': return 'DEVOTION_PRAYER';
      default: return 'OPEN_MULTIPURPOSE';
    }
  };

  const toggleDay = (dow: number) => {
    setSelectedDays((prev) => {
      if (prev.includes(dow)) {
        return prev.length > 1 ? prev.filter((item) => item !== dow) : prev;
      }
      return [...prev, dow].sort((a, b) => a - b);
    });
  };

  const handleAddToPlan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;

    const selectedCat = categoryPlans[taskCategory] || categories[0];
    const categoryTitle = selectedCat?.title || 'Focus';
    const categoryColor = selectedCat?.color || '#0082ff';
    const domain = getDomainType(taskCategory);
    const cleanTitle = (taskTitle || '').trim();
    const startTimeVal = (taskTime || '08:00 AM').trim() || 'Flexible';
    const durationVal = Number(taskDuration) || 45;

    const conflict = checkScheduleConflict({
      proposedTask: {
        title: cleanTitle,
        startTime: startTimeVal,
        durationMin: durationVal,
        categoryId: taskCategory,
        domain,
        badge: categoryTitle,
      },
      dateStr: taskDate,
      dayOfWeek: cadence !== 'daily' ? selectedDays[0] : undefined,
      existingTasks: dayTasks,
      isAlreadyScopedToDay: true,
      categoryPlans,
      timeFormat,
    });

    if (conflict.hasConflict) {
      setScheduleConflict(conflict);
      setIsConflictModalOpen(true);
      try { soundEngine.playTouchSound(); } catch {}
      return;
    }

    const defaultChecklist = [
      { id: `chk-${Date.now()}-1`, text: 'Initial set up', done: false },
      { id: `chk-${Date.now()}-2`, text: 'Execute deliberate focus', done: false },
    ];

    if (cadence === 'daily') {
      addTask({
        title: cleanTitle,
        startTime: startTimeVal,
        durationMin: durationVal,
        completed: false,
        color: categoryColor,
        badge: categoryTitle,
        domain,
        checklist: defaultChecklist,
        date: taskDate,
        dayOfWeek: selectedDow,
      });
    } else if (cadence === 'weekly') {
      // Weekly cadence: add across selected days of the week & collaborate with Main Plan weeklyScheduleSummary
      const currentDow = (selectedDateObj.getDay() + 6) % 7 + 1;
      const monday = new Date(selectedDateObj);
      monday.setDate(selectedDateObj.getDate() - (currentDow - 1));

      selectedDays.forEach((dayNum) => {
        const targetD = new Date(monday);
        targetD.setDate(monday.getDate() + (dayNum - 1));
        const tDateStr = getLocalDateStr(targetD);
        addTask({
          title: cleanTitle,
          startTime: startTimeVal,
          durationMin: durationVal,
          completed: false,
          color: categoryColor,
          badge: categoryTitle,
          domain,
          checklist: defaultChecklist,
          date: tDateStr,
          dayOfWeek: dayNum,
        });
      });

      try {
        const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
        const existingSummary = selectedCat?.weeklyScheduleSummary || [];
        const newSlots = selectedDays.map((dn) => `${dayNames[dn - 1]} ${startTimeVal}: ${cleanTitle} (${durationVal}m)`);
        const mergedSummary = Array.from(new Set([...existingSummary, ...newSlots]));
        updateCategorySchedule(taskCategory, mergedSummary, selectedCat?.weeklyTargetHours || 5);
      } catch {}
    } else {
      // Monthly cadence: repeat across selected days for N weeks (1..12)
      const currentDow = (selectedDateObj.getDay() + 6) % 7 + 1;
      const monday = new Date(selectedDateObj);
      monday.setDate(selectedDateObj.getDate() - (currentDow - 1));
      const weeks = Math.max(1, Math.min(monthlyWeeks, 12));

      for (let w = 0; w < weeks; w++) {
        selectedDays.forEach((dayNum) => {
          const targetD = new Date(monday);
          targetD.setDate(monday.getDate() + w * 7 + (dayNum - 1));
          const tDateStr = getLocalDateStr(targetD);
          addTask({
            title: cleanTitle,
            startTime: startTimeVal,
            durationMin: durationVal,
            completed: false,
            color: categoryColor,
            badge: categoryTitle,
            domain,
            checklist: defaultChecklist,
            date: tDateStr,
            dayOfWeek: dayNum,
            notes: `Monthly Block (Week ${w + 1})`,
          });
        });
      }

      try {
        const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
        const existingSummary = selectedCat?.weeklyScheduleSummary || [];
        const newSlots = selectedDays.map((dn) => `${dayNames[dn - 1]} ${startTimeVal}: ${cleanTitle} (${durationVal}m)`);
        const mergedSummary = Array.from(new Set([...existingSummary, ...newSlots]));
        updateCategorySchedule(taskCategory, mergedSummary, selectedCat?.weeklyTargetHours || 5);
      } catch {}
    }

    setTaskTitle('');
    try { soundEngine.playChime(); } catch {}
    try { confetti({ particleCount: 35, spread: 60, origin: { y: 0.6 } }); } catch {}

    const cadenceLabel =
      cadence === 'daily'
        ? taskDate
        : cadence === 'weekly'
        ? `Weekly (${selectedDays.length} ${selectedDays.length === 1 ? 'day' : 'days'})`
        : `Monthly (${monthlyWeeks} weeks)`;

    setSavedSuccessMessage(
      language === 'am'
        ? `"${cleanTitle}" ወደ ዋናው እቅድ ተቀምጧል!`
        : `Saved "${cleanTitle}" to Main Plan (${cadenceLabel})`
    );

    setTimeout(() => {
      setSavedSuccessMessage(null);
      onClose();
    }, 1250);
  };

  const DAY_CHIPS = [
    { dow: 1, label: 'Mon' },
    { dow: 2, label: 'Tue' },
    { dow: 3, label: 'Wed' },
    { dow: 4, label: 'Thu' },
    { dow: 5, label: 'Fri' },
    { dow: 6, label: 'Sat' },
    { dow: 7, label: 'Sun' },
  ];

  return (
    <div
      className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-[#181e29] border border-slate-200/80 dark:border-slate-700/80 w-full max-w-lg rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#0082ff]/10 text-[#0082ff] flex items-center justify-center">
              <Calendar size={16} />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                {language === 'am' ? 'አዲስ የእቅድ ብሎክ ጨምር' : 'Plan Routine Block'}
              </h3>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onClose();
                setActiveTab('planner');
              }}
              className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-[#0082ff] hover:bg-blue-50 dark:hover:bg-blue-900/30 flex items-center gap-1 transition cursor-pointer"
            >
              <span>{language === 'am' ? 'ሙሉ እቅድ' : 'Open Plan'}</span>
              <ArrowRight size={12} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Saved Confirmation State */}
        {savedSuccessMessage ? (
          <div className="py-8 px-4 text-center space-y-3 animate-fadeIn">
            <div className="w-14 h-14 rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center mx-auto shadow-xs">
              <CheckCircle2 size={32} strokeWidth={2.5} />
            </div>
            <div className="space-y-1">
              <h4 className="text-base font-black text-slate-900 dark:text-white">
                {language === 'am' ? 'በተሳካ ሁኔታ ተቀምጧል!' : 'Saved Successfully!'}
              </h4>
              <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {savedSuccessMessage}
              </p>
            </div>
          </div>
        ) : (
        /* Single-Function Plan Form synced with Main Plan */
        <form onSubmit={handleAddToPlan} className="space-y-4">
          {/* 1. Select Category */}
          <div>
            <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-2">
              {language === 'am' ? '1. ዋና ዘርፍ ምረጥ' : '1. Category'}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {categories.map((cat) => {
                const Icon = resolveCategoryIcon(cat.id, cat.icon);
                const isSelected = taskCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setTaskCategory(cat.id);
                      try { soundEngine.playTouchSound(); } catch {}
                    }}
                    className={`p-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-all cursor-pointer ${
                      isSelected
                        ? 'text-white shadow-sm'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                    style={{
                      backgroundColor: isSelected ? cat.color : undefined,
                      borderColor: isSelected ? cat.color : undefined,
                    }}
                  >
                    <Icon size={14} className="shrink-0" />
                    <span className="truncate">{cat.title}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Title */}
          <div>
            <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1.5">
              {language === 'am' ? '2. የእቅድ ርዕስ' : '2. Plan Title'}
            </label>
            <input
              type="text"
              required
              autoFocus
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder={language === 'am' ? 'ለምሳሌ፡ የጧት ስፖርት ወይም ቼዝ...' : 'e.g., Deep Tactics Puzzles or Compound Workout'}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#0082ff]"
            />
          </div>

          {/* 3. Date / Cadence + Start Time & Duration */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setCadence('daily')}
                  className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                    cadence === 'daily'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {language === 'am' ? 'ዕለታዊ' : 'Daily'}
                </button>
                <button
                  type="button"
                  onClick={() => setCadence('weekly')}
                  className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                    cadence === 'weekly'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {language === 'am' ? 'ሳምንታዊ' : 'Weekly'}
                </button>
                <button
                  type="button"
                  onClick={() => setCadence('monthly')}
                  className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                    cadence === 'monthly'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {language === 'am' ? 'ወርሃዊ' : 'Monthly'}
                </button>
              </div>
            </div>

            {cadence !== 'daily' && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {DAY_CHIPS.map((dc) => {
                    const active = selectedDays.includes(dc.dow);
                    return (
                      <button
                        key={dc.dow}
                        type="button"
                        onClick={() => toggleDay(dc.dow)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer border ${
                          active
                            ? 'bg-[#0082ff] text-white border-[#0082ff] shadow-xs'
                            : 'bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {dc.label}
                      </button>
                    );
                  })}
                </div>
                {cadence === 'monthly' && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      {language === 'am' ? 'ለስንት ሳምንታት:' : 'Repeat for:'}
                    </span>
                    {[2, 4, 8, 12].map((wk) => (
                      <button
                        key={wk}
                        type="button"
                        onClick={() => setMonthlyWeeks(wk)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer border ${
                          monthlyWeeks === wk
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                            : 'bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {wk} {language === 'am' ? 'ሳምንት' : 'wks'}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className={`grid gap-2.5 ${cadence === 'daily' ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'}`}>
              {cadence === 'daily' && (
                <div>
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">
                    {language === 'am' ? 'ቀን' : 'Date'}
                  </label>
                  <input
                    type="date"
                    value={taskDate}
                    onChange={(e) => setTaskDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#0082ff]"
                  />
                </div>
              )}

              <div>
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">
                  {language === 'am' ? 'መጀመሪያ ሰዓት' : 'Start Time'}
                </label>
                <input
                  type="text"
                  value={taskTime}
                  onChange={(e) => setTaskTime(e.target.value)}
                  placeholder="08:00 AM"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#0082ff]"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">
                  {language === 'am' ? 'ቆይታ' : 'Duration'}
                </label>
                <DurationPicker
                  value={taskDuration}
                  onChange={setTaskDuration}
                  size="md"
                  className="w-full justify-between"
                />
              </div>
            </div>
          </div>

          {/* Available Free Slots Helper */}
          {availableFreeSlots.length > 0 && (
            <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-800/40">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider mb-1.5">
                <Clock size={11} />
                <span>{language === 'am' ? 'ክፍት ሰዓታት' : 'Free Slots'}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {availableFreeSlots.slice(0, 4).map((slot, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setTaskTime(slot.start)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold transition cursor-pointer ${
                      taskTime === slot.start
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/60 hover:bg-emerald-100/60'
                    }`}
                  >
                    {slot.start}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Submit */}
          <button
            type="submit"
            className="w-full py-3 bg-[#0082ff] hover:bg-blue-600 text-white rounded-2xl text-xs font-bold shadow-sm transition cursor-pointer active:scale-98 flex items-center justify-center gap-2"
          >
            <Plus size={16} />
            <span>{language === 'am' ? 'ወደ ዋናው እቅድ ጨምር' : 'Save to Main Plan'}</span>
          </button>
        </form>
        )}
      </div>

      {/* Schedule Conflict Guard Modal */}
      <ScheduleConflictNotificationModal
        isOpen={isConflictModalOpen}
        onClose={() => setIsConflictModalOpen(false)}
        conflict={scheduleConflict}
        onSelectSuggestedSlot={(suggestedTime) => {
          setTaskTime(suggestedTime);
          setIsConflictModalOpen(false);
        }}
      />
    </div>
  );
};
