// The lesson popup opened from the timetable: topic, who came, stars, save, move or cancel.

export const lessonDayStrings = {
  en: {
    topic: 'Topic', pickTopic: 'Pick the topic (from the linked base)', noBase: 'No base is linked to this group', noTopics: 'No topics left in the base', currentTopic: (t) => `Topic: ${t}`,
    students: 'Students', came: 'Came', absent: 'Absent', allCame: 'Everyone came', notMarked: 'Not marked', noStudents: 'There are no students in this group.',
    save: 'Save', saving: 'Saving…', move: 'Move the lesson', cancelLesson: 'Lesson cancelled', markEvery: 'Mark every student first: came or absent.',
    future: 'This lesson has not come yet. You can move it.', stateDone: 'The lesson was taught', stateMissing: 'Marked as missed', stateMoved: (to) => `The lesson was moved to ${to}`,
    moveTitle: 'Move the lesson to another day', moveDay: 'New day', moveFrom: 'From', moveTo: 'To', moveConfirm: 'Move', moveHint: 'Pick a free day and the time of the lesson. The calendar and the Telegram group are updated.', back: 'Back',
    cancelAsk: 'Cancel this lesson? The next free day takes its place on the calendar, students\' paid-until dates move with it, and nobody is paid for this day.', cancelNext: (day, time) => `Next free day: ${day}${time}`, cancelNone: 'No free day was found in the next 10 weeks. Use "Move the lesson" and pick a day.', cancelYes: 'Yes, cancel it', cancel: 'Cancel', closeLabel: 'Close',
    payNote: 'Saving counts the lesson as taught and paid.',
  },
  ru: {
    topic: 'Тема', pickTopic: 'Выберите тему (из привязанной базы)', noBase: 'К группе не привязана база', noTopics: 'В базе не осталось тем', currentTopic: (t) => `Тема: ${t}`,
    students: 'Ученики', came: 'Пришёл', absent: 'Не пришёл', allCame: 'Пришли все', notMarked: 'Не отмечен', noStudents: 'В группе нет учеников.',
    save: 'Сохранить', saving: 'Сохраняю…', move: 'Перенести урок', cancelLesson: 'Урок отменён', markEvery: 'Сначала отметьте каждого ученика: пришёл или нет.',
    future: 'Этот урок ещё не наступил. Его можно перенести.', stateDone: 'Урок проведён', stateMissing: 'Отмечен как пропущенный', stateMoved: (to) => `Урок перенесён на ${to}`,
    moveTitle: 'Перенести урок на другой день', moveDay: 'Новый день', moveFrom: 'С', moveTo: 'До', moveConfirm: 'Перенести', moveHint: 'Выберите свободный день и время урока. Календарь и группа в Telegram обновятся.', back: 'Назад',
    cancelAsk: 'Отменить этот урок? Ближайший свободный день встанет на его место в календаре, даты оплаты учеников сдвинутся, а за этот день никто не получит оплату.', cancelNext: (day, time) => `Ближайший свободный день: ${day}${time}`, cancelNone: 'Свободного дня в ближайшие 10 недель не нашлось. Используйте «Перенести урок» и выберите день.', cancelYes: 'Да, отменить', cancel: 'Отмена', closeLabel: 'Закрыть',
    payNote: 'Сохранение засчитывает урок как проведённый и оплачиваемый.',
  },
  uz: {
    topic: 'Mavzu', pickTopic: 'Mavzuni tanlang (biriktirilgan bazadan)', noBase: 'Bu guruhga baza biriktirilmagan', noTopics: 'Bazada mavzu qolmadi', currentTopic: (t) => `Mavzu: ${t}`,
    students: 'O‘quvchilar', came: 'Keldi', absent: 'Kelmadi', allCame: 'Hammasi keldi', notMarked: 'Belgilanmagan', noStudents: 'Guruhda o‘quvchi yo‘q.',
    save: 'Saqlash', saving: 'Saqlanmoqda…', move: 'Darsni ko‘chirish', cancelLesson: 'Dars bekor qilindi', markEvery: 'Avval har bir o‘quvchini belgilang: keldi yoki kelmadi.',
    future: 'Bu dars hali kelmadi. Uni ko‘chirish mumkin.', stateDone: 'Dars o‘tilgan', stateMissing: 'O‘tkazib yuborilgan deb belgilangan', stateMoved: (to) => `Dars ${to} ga ko‘chirilgan`,
    moveTitle: 'Darsni boshqa kunga ko‘chirish', moveDay: 'Yangi kun', moveFrom: 'Boshlanishi', moveTo: 'Tugashi', moveConfirm: 'Ko‘chirish', moveHint: 'Bo‘sh kunni va dars vaqtini tanlang. Kalendar va Telegram guruhi yangilanadi.', back: 'Orqaga',
    cancelAsk: 'Bu dars bekor qilinsinmi? Kalendarda uning o‘rniga eng yaqin bo‘sh kun qo‘yiladi, o‘quvchilarning to‘lov muddati ham siljiydi va bu kun uchun to‘lov bo‘lmaydi.', cancelNext: (day, time) => `Eng yaqin bo‘sh kun: ${day}${time}`, cancelNone: 'Keyingi 10 haftada bo‘sh kun topilmadi. «Darsni ko‘chirish» orqali kunni o‘zingiz tanlang.', cancelYes: 'Ha, bekor qilinsin', cancel: 'Bekor qilish', closeLabel: 'Yopish',
    payNote: 'Saqlash darsni o‘tilgan va to‘lanadigan deb hisoblaydi.',
  },
};
