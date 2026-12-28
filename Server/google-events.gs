// Lets Glint add events to your Google Calendar. It runs in your own Google account, at script.google.com.
// Its web address is the only key, so keep it as secret as a password. All it can do is add an event.
function doPost(request) {
  const { title, place, allDay, start, end } = JSON.parse(request.postData.contents);
  const calendar = CalendarApp.getDefaultCalendar(), more = place ? { location: place } : {};
  // A day such as 2026-12-31, where this script is. Google also ends a whole day when the next begins.
  const day = text => {
    const [year, month, date] = text.split('-').map(Number);
    return new Date(year, month - 1, date);
  };
  if (allDay) calendar.createAllDayEvent(title, day(start), day(end), more);
  else calendar.createEvent(title, new Date(start), new Date(end), more);
  return ContentService.createTextOutput(JSON.stringify({ saved: true })).setMimeType(ContentService.MimeType.JSON);
}

// Run this once, so that Google asks you to allow it. It changes nothing.
function allow() {
  console.log(`Glint may add events to ${CalendarApp.getDefaultCalendar().getName()}`);
}
