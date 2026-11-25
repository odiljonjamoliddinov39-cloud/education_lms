// The lesson popup opened from the timetable: topic, who came, stars, save, move or missed.

export const lessonDayStrings = {
  en: {
    topic: 'Topic', pickTopic: 'Pick the topic (from the linked base)', noBase: 'No base is linked to this group', noTopics: 'No topics left in the base', currentTopic: (t) => `Topic: ${t}`,
    students: 'Students', came: 'Came', absent: 'Absent', allCame: 'Everyone came', notMarked: 'Not marked', noStudents: 'There are no students in this group.',
    save: 'Save', saving: 'Saving…', move: 'Move the lesson', missed: 'Lesson missed', markEvery: 'Mark every student first: came or absent.',
    future: 'This lesson has not come yet. You can move it.', stateDone: 'The lesson was taught', stateMissing: 'Marked as missed', stateMoved: (to) => `The lesson was moved to ${to}`,
    moveTitle: 'Move the lesson to another day', moveDay: 'New day', moveFrom: 'From', moveTo: 'To', moveConfirm: 'Move', moveHint: 'Pick a free day and the time of the lesson. The calendar and the Telegram group are updated.', back: 'Back',
    missedAsk: 'Mark this lesson as never held? The marks are cleared, the day goes red and it is not paid.', missedYes: 'Yes, missed', cancel: 'Cancel', closeLabel: 'Close',
    payNote: 'Saving counts the lesson as taught and paid.',
  },
  ru: {
    topic: 'Тема', pickTopic: 'Выберите тему (из привязанной базы)', noBase: 'К группе не привязана база', noTopics: 'В базе не осталось тем', currentTopic: (t) => `Тема: ${t}`,
    students: 'Ученики', came: 'Пришёл', absent: 'Не пришёл', allCame: 'Пришли все', notMarked: 'Не отмечен', noStudents: 'В группе нет учеников.',
    save: 'Сохранить', saving: 'Сохраняю…', move: 'Перенести урок', missed: 'Урок не состоялся', markEvery: 'Сначала отметьте каждого ученика: пришёл или нет.',
    future: 'Этот урок ещё не наступил. Его можно перенести.', stateDone: 'Урок проведён', stateMissing: 'Отмечен как пропущенный', stateMoved: (to) => `Урок перенесён на ${to}`,
    moveTitle: 'Перенести урок на другой день', moveDay: 'Новый день', moveFrom: 'С', moveTo: 'До', moveConfirm: 'Перенести', moveHint: 'Выберите свободный день и время урока. Календарь и группа в Telegram обновятся.', back: 'Назад',
    missedAsk: 'Отметить, что урок не проводился? Отметки очистятся, день станет красным, оплаты за него не будет.', missedYes: 'Да, не состоялся', cancel: 'Отмена', closeLabel: 'Закрыть',
    payNote: 'Сохранение засчитывает урок как проведённый и оплачиваемый.',
  },
  uz: {
    topic: 'Mavzu', pickTopic: 'Mavzuni tanlang (biriktirilgan bazadan)', noBase: 'Bu guruhga baza biriktirilmagan', noTopics: 'Bazada mavzu qolmadi', currentTopic: (t) => `Mavzu: ${t}`,
    students: 'O‘quvchilar', came: 'Keldi', absent: 'Kelmadi', allCame: 'Hammasi keldi', notMarked: 'Belgilanmagan', noStudents: 'Guruhda o‘quvchi yo‘q.',
    save: 'Saqlash', saving: 'Saqlanmoqda…', move: 'Darsni ko‘chirish', missed: 'Dars bo‘lmadi', markEvery: 'Avval har bir o‘quvchini belgilang: keldi yoki kelmadi.',
    future: 'Bu dars hali kelmadi. Uni ko‘chirish mumkin.', stateDone: 'Dars o‘tilgan', stateMissing: 'O‘tkazib yuborilgan deb belgilangan', stateMoved: (to) => `Dars ${to} ga ko‘chirilgan`,
    moveTitle: 'Darsni boshqa kunga ko‘chirish', moveDay: 'Yangi kun', moveFrom: 'Boshlanishi', moveTo: 'Tugashi', moveConfirm: 'Ko‘chirish', moveHint: 'Bo‘sh kunni va dars vaqtini tanlang. Kalendar va Telegram guruhi yangilanadi.', back: 'Orqaga',
    missedAsk: 'Bu dars umuman o‘tmagan deb belgilansinmi? Belgilar tozalanadi, kun qizil bo‘ladi va u uchun to‘lov bo‘lmaydi.', missedYes: 'Ha, bo‘lmadi', cancel: 'Bekor qilish', closeLabel: 'Yopish',
    payNote: 'Saqlash darsni o‘tilgan va to‘lanadigan deb hisoblaydi.',
  },
};
