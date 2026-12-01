import React, { useState, useEffect } from 'react';
import { X, Plus, Clock, Calendar, ArrowRight } from 'lucide-react';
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

interface PlanningModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultTab?: 'daily' | 'weekly' | 'monthly' | 'systematic';
}

export const PlanningModal: React.FC<PlanningModalProps> = ({ isOpen, onClose }) => {
  const {
    addTask,
    categoryPlans,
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

  const [scheduleConflict, setScheduleConflict] = useState<ScheduleConflictResult | null>(null);
  const [isConflictModalOpen, setIsConflictModalOpen] = useState(false);

  // Ensure selected category always exists & pick next available free slot on open
  useEffect(() => {
    if (!isOpen) return;
    const todayStr = getLocalDateStr(new Date());
    setTaskDate(todayStr);
    if (!categoryPlans[taskCategory] && categories[0]?.id) {
      setTaskCategory(categories[0].id);
    }
    const slots = getAvailableFreeSlots({
      existingTasks: getDaySchedule(new Date()).tasks,
      dateStr: todayStr,
      proposedDurationMin: Number(taskDuration) || 45,
      timeFormat,
      isAlreadyScopedToDay: true,
    });
    if (slots.length > 0) {
      setTaskTime(slots[0].startTime);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const [y, m, d] = taskDate.split('-').map(Number);
  const selectedDateObj = new Date(y, (m || 1) - 1, d || 1);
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

  const handleAddToPlan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;

    const selectedCat = categoryPlans[taskCategory] || categories[0];

    const conflict = checkScheduleConflict({
      proposedTask: {
        title: taskTitle.trim(),
        startTime: taskTime.trim() || 'Flexible',
        durationMin: Number(taskDuration),
        categoryId: taskCategory,
        domain: getDomainType(taskCategory),
        badge: selectedCat?.title?.split(' ')[0] || 'Focus',
      },
      dateStr: taskDate,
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

    addTask({
      domain: getDomainType(taskCategory),
      title: taskTitle.trim(),
      startTime: taskTime.trim() || 'Flexible',
      durationMin: Number(taskDuration),
      completed: false,
      date: taskDate,
      color: selectedCat?.color || '#0082ff',
      badge: selectedCat?.title?.split(' ')[0] || 'Focus',
      checklist: [
        { id: `c-${Date.now()}-1`, text: 'Initial set up', done: false },
        { id: `c-${Date.now()}-2`, text: 'Execute deliberate focus', done: false },
      ],
    });

    setTaskTitle('');
    try { soundEngine.playPencil(); } catch {}
    onClose();
  };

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
                {language === 'am' ? 'አዲስ የእቅድ ብሎክ ጨምር' : 'Quick Plan Block'}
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
              <span>{language === 'am' ? 'ሙሉ እቅድ' : 'Full Plan'}</span>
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

        {/* Single-Function Simplified Plan Form */}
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
              placeholder={language === 'am' ? 'ለምሳሌ፡ የጧት ስፖርት ወይም ቼዝ...' : 'e.g., Deep Focus Session or Workout'}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#0082ff]"
            />
          </div>

          {/* 3. Date, Start Time & Duration */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
                    onClick={() => setTaskTime(slot.startTime)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold transition cursor-pointer ${
                      taskTime === slot.startTime
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/60 hover:bg-emerald-100/60'
                    }`}
                  >
                    {slot.startTime}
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
            <span>{language === 'am' ? 'ወደ እቅድ ጨምር' : 'Add to Plan'}</span>
          </button>
        </form>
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
