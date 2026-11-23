// Strings for a group's attendance window (Groups → Attendance).

export const attendanceStrings = {
  en: {
    button: 'Attendance', title: (g) => `Attendance · ${g}`, loading: 'Loading…', prev: 'Previous month', next: 'Next month',
    hint: 'Attendance is marked only on the group\'s lesson days, and never before the day. A past lesson day without attendance shows red: mark it, or move the lesson to another day.',
    status: { held: 'Held', missing: 'Not marked', today: 'Today', pending: 'Upcoming', moved: 'Moved' },
    movedTo: (d) => `moved to ${d}`, movedFrom: (d) => `moved from ${d}`, noDays: 'This group has no lesson days in this month.',
    mark: 'Mark attendance', marking: 'Marking…', markNote: 'Everyone in the group is marked present; adjust single students in Lessons.', move: 'Move to another day', moveTo: 'New day', moveSave: 'Move', moveNote: 'The Telegram group of the lesson is told about the move.', cancel: 'Cancel',
    students: 'Students', left: (n) => `${n} lessons left`, debt: (n) => `${n} lessons in debt`, trial: 'probniy', onBreak: 'on break', noStudents: 'No students in the group.',
    moves: 'Recent moves', errorGeneric: 'Could not save. Try again.',
  },
  ru: {
    button: 'Посещаемость', title: (g) => `Посещаемость · ${g}`, loading: 'Загрузка…', prev: 'Прошлый месяц', next: 'Следующий месяц',
    hint: 'Посещаемость отмечается только в дни уроков группы и никогда заранее. Прошедший день урока без отметки выделен красным: отметьте его или перенесите урок на другой день.',
    status: { held: 'Проведён', missing: 'Не отмечен', today: 'Сегодня', pending: 'Впереди', moved: 'Перенесён' },
    movedTo: (d) => `перенесён на ${d}`, movedFrom: (d) => `перенесён с ${d}`, noDays: 'В этом месяце у группы нет дней уроков.',
    mark: 'Отметить посещаемость', marking: 'Отмечаем…', markNote: 'Все в группе отмечаются присутствующими; отдельных учеников можно поправить в «Уроках».', move: 'Перенести на другой день', moveTo: 'Новый день', moveSave: 'Перенести', moveNote: 'Telegram-группа урока получит сообщение о переносе.', cancel: 'Отмена',
    students: 'Ученики', left: (n) => `осталось уроков: ${n}`, debt: (n) => `долг уроков: ${n}`, trial: 'пробный', onBreak: 'на перерыве', noStudents: 'В группе нет учеников.',
    moves: 'Последние переносы', errorGeneric: 'Не удалось сохранить. Попробуйте ещё раз.',
  },
  uz: {
    button: 'Davomat', title: (g) => `Davomat · ${g}`, loading: 'Yuklanmoqda…', prev: 'Oldingi oy', next: 'Keyingi oy',
    hint: 'Davomat faqat guruhning dars kunlarida belgilanadi va hech qachon oldindan emas. Davomatsiz o‘tgan dars kuni qizil bo‘ladi: uni belgilang yoki darsni boshqa kunga ko‘chiring.',
    status: { held: 'O‘tgan', missing: 'Belgilanmagan', today: 'Bugun', pending: 'Kutilmoqda', moved: 'Ko‘chirilgan' },
    movedTo: (d) => `${d} ga ko‘chirilgan`, movedFrom: (d) => `${d} dan ko‘chirilgan`, noDays: 'Bu oyda guruhda dars kunlari yo‘q.',
    mark: 'Davomatni belgilash', marking: 'Belgilanmoqda…', markNote: 'Guruhdagi hamma kelgan deb belgilanadi; alohida o‘quvchini «Darslar»da to‘g‘rilash mumkin.', move: 'Boshqa kunga ko‘chirish', moveTo: 'Yangi kun', moveSave: 'Ko‘chirish', moveNote: 'Darsning Telegram guruhiga ko‘chirish haqida xabar yuboriladi.', cancel: 'Bekor qilish',
    students: 'O‘quvchilar', left: (n) => `${n} ta dars qoldi`, debt: (n) => `${n} ta dars qarz`, trial: 'probniy', onBreak: 'tanaffusda', noStudents: 'Guruhda o‘quvchi yo‘q.',
    moves: 'So‘nggi ko‘chirishlar', errorGeneric: 'Saqlab bo‘lmadi. Qayta urinib ko‘ring.',
  },
};
