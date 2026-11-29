import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const LANG_KEY = '7la2.lang';

const en = {
  skip: 'Skip to content', loading: 'Loading…', retry: 'Try again', save: 'Save', noReviews: 'No reviews yet',
  brand: 'Ehlaqly', footer: 'Ehlaqly · Barber booking in Egypt',
  'nav.shops': 'Barber shops', 'nav.bookings': 'My bookings', 'nav.account': 'Account', 'nav.barber': 'My work', 'nav.owner': 'My shop', 'nav.admin': 'Admin', 'nav.login': 'Sign in', 'nav.logout': 'Sign out',
  'role.client': 'Client', 'role.barber': 'Barber', 'role.owner': 'Shop owner', 'role.admin': 'Admin',
  'status.pending_payment': 'Awaiting payment', 'status.booked': 'Booked', 'status.in_service': 'In service', 'status.completed': 'Completed', 'status.cancelled': 'Cancelled', 'status.no_show': 'No-show',
  'shopStatus.active': 'Active', 'shopStatus.pending': 'Pending approval', 'shopStatus.suspended': 'Suspended',
  'payout.pending': 'Pending', 'payout.paid': 'Paid',
  'day.0': 'Sun', 'day.1': 'Mon', 'day.2': 'Tue', 'day.3': 'Wed', 'day.4': 'Thu', 'day.5': 'Fri', 'day.6': 'Sat',
  'metric.completed_visits': 'Completed visits', 'metric.avg_rating': 'Average rating', 'metric.on_time_rate': 'On-time rate (%)', 'metric.no_show_rate': 'No-show rate (%)', 'metric.repeat_client_rate': 'Repeat-client rate (%)', 'metric.revenue': 'Revenue (piasters)',

  'login.title': 'Sign in', 'login.sub': 'Use your Egyptian mobile number. We will send you a code.', 'login.phone': 'Mobile number', 'login.phoneHint': 'For example 01012345678',
  'login.sendCode': 'Send code', 'login.sent': 'We sent a 6-digit code to {phone}.', 'login.code': 'Code', 'login.name': 'Your name', 'login.nameHint': 'Optional. Shown to barbers and shops.',
  'login.referral': 'Friend’s referral code', 'login.referralHint': 'Optional. Only for new accounts.', 'login.verify': 'Sign in', 'login.changeNumber': 'Use another number',

  'auth.signIn': 'Sign in', 'auth.signUp': 'Create account', 'auth.createAccount': 'Create account', 'auth.loginTitle': 'Welcome back', 'auth.loginSub': 'Sign in with your mobile number and password.',
  'auth.registerTitle': 'Create your account', 'auth.registerSub': 'It takes less than a minute. No codes, no waiting.', 'auth.password': 'Password', 'auth.passwordHint': 'At least {n} characters.',
  'auth.confirm': 'Confirm password', 'auth.mismatch': 'The passwords do not match.', 'auth.show': 'Show', 'auth.hide': 'Hide',
  'auth.noAccount': 'New to Ehlaqly?', 'auth.haveAccount': 'Already have an account?',
  'auth.sideTitle': 'Your barber, on your time.', 'auth.point1': 'Find shops near you', 'auth.point2': 'Pick your barber and a free slot', 'auth.point3': 'Earn free visits as you go',
  'account.password': 'Password', 'account.passwordSet': 'Change the password you sign in with.', 'account.passwordNone': 'Set a password so you can sign in with your number and password.',
  'account.currentPassword': 'Current password', 'account.newPassword': 'New password', 'account.savePassword': 'Save password', 'account.passwordSaved': 'Password saved.',

  'home.title': 'Find a barber near you', 'home.sub': 'Pick a shop, choose your barber and book a time in a few taps.', 'home.city': 'City', 'home.cityPlaceholder': 'All cities',
  'home.radius': 'Distance', 'home.km': '{n} km', 'home.useLocation': 'Use my location', 'home.located': 'Using your location', 'home.defaultArea': 'Showing shops near central Cairo. Share your location to see the closest ones.',
  'home.noGeo': 'Your browser cannot share its location.', 'home.geoDenied': 'Location was not shared. Showing central Cairo.', 'home.empty': 'No shops found here yet. Try a bigger distance.',
  'home.featured': 'Featured', 'home.count': '{n} shops', 'home.widen': 'Search up to 50 km', 'home.away': '{n} km away',

  'shop.openMap': 'Open in maps', 'shop.loyaltyOn': 'Every {n}th visit is free', 'shop.progress': '{n} of {total} visits', 'shop.voucherReady': 'You have a free visit here. Choose it when you book.',
  'shop.nameAr': 'Name (Arabic)', 'shop.nameEn': 'Name (English)', 'shop.address': 'Address', 'shop.lat': 'Latitude', 'shop.lng': 'Longitude',

  'book.step1': '1. Choose services', 'book.step2': '2. Choose your barber', 'book.step3': '3. Choose a time', 'book.step4': '4. Confirm',
  'book.noServices': 'This shop has not added services yet.', 'book.noBarbers': 'This shop has no barbers yet.', 'book.barber': 'Barber', 'book.minutes': '{n} min', 'book.reviews': 'Reviews',
  'book.date': 'Date', 'book.pickFirst': 'Choose services and a barber to see free times.', 'book.noSlots': 'No free times on this day. Try another date.',
  'book.cash': 'Pay at the shop', 'book.cashHint': 'Cash after your visit', 'book.online': 'Pay online', 'book.onlineHint': 'Card or wallet. Your time is held for 15 minutes.',
  'book.promo': 'Promo code', 'book.useVoucher': 'Use my free visit', 'book.useCredits': 'Use my credit ({amount})', 'book.services': 'Services', 'book.duration': 'Duration', 'book.when': 'Time', 'book.total': 'Total',
  'book.discountsNote': 'Discounts are applied when you confirm.', 'book.confirm': 'Confirm booking', 'book.loginToBook': 'Sign in to book',
  'book.confirmed': 'Your booking is confirmed.', 'book.pendingPayment': 'Your time is held. Pay within 15 minutes to confirm.', 'book.payWithin': 'The time is released if payment is not completed within 15 minutes.',
  'book.payNow': 'Pay now', 'book.viewBookings': 'View my bookings', 'book.saved': 'You saved {amount}.',

  'bookings.title': 'My bookings', 'bookings.upcoming': 'Upcoming', 'bookings.past': 'Past', 'bookings.empty': 'You have no bookings yet.', 'bookings.find': 'Find a barber', 'bookings.with': 'with {name}',
  'bookings.cancel': 'Cancel', 'bookings.confirmCancel': 'Cancel this booking?', 'admin.confirmSuspend': 'Suspend this shop? It will stop taking bookings.', 'bookings.cancelled': 'Booking cancelled.', 'bookings.cancelledRefund': 'Booking cancelled. Your payment will be refunded.',
  'bookings.confirmVisit': 'Confirm visit', 'bookings.confirmedVisit': 'Thanks for confirming.', 'bookings.counted': 'Counted toward your free visit: {n} of {total}.', 'bookings.voucherEarned': 'You earned a free visit. Use it on your next booking.',
  'bookings.review': 'Rate', 'bookings.rate': 'How was your visit with {name}?', 'bookings.comment': 'Add a comment (optional)', 'bookings.sendReview': 'Send review', 'bookings.thanks': 'Thanks for your review.',
  'bookings.rebook': 'Book again', 'bookings.nextFree': 'Next free times', 'bookings.rebooked': 'Booked again.',

  'account.title': 'Account', 'account.refer': 'Invite a friend', 'account.referSub': 'You and your friend each get {amount} credit after their first visit.', 'account.referSubNone': 'Share your code with friends.',
  'account.copyLink': 'Copy link', 'account.copied': 'Copied', 'account.referStats': '{joined} joined · {rewarded} rewarded', 'account.credit': 'Your credit', 'account.creditHint': 'Use it when you book.',
  'account.loyalty': 'Free visits', 'account.noLoyalty': 'Shops that run a free-visit program will show your progress here.', 'account.paused': 'Paused', 'account.voucher': 'Free visit', 'account.voucherUse': 'Tap to book it.',
  'account.favourites': 'Favourites', 'account.openShop': 'Own a barber shop?', 'account.openShopSub': 'Add your shop. It goes live after we approve it.', 'account.createShop': 'Create shop', 'account.shopCreated': 'Shop created. It will appear in “My shop” once you refresh the page.',

  'barber.title': 'My work', 'barber.schedule': 'Schedule', 'barber.stats': 'Earnings and KPIs', 'barber.noBookings': 'No upcoming bookings.', 'barber.start': 'Start', 'barber.complete': 'Complete', 'barber.noShow': 'No-show', 'barber.updated': 'Updated.',
  'barber.range.month': 'This month', 'barber.range.30': 'Last 30 days', 'barber.myShare': 'My earnings', 'barber.ofRevenue': '{pct}% of {amount}', 'barber.freeVisits': '{n} free', 'barber.reviewsCount': '{n} reviews',
  'barber.daily': 'Revenue by day', 'barber.noEarnings': 'No completed visits in this period.', 'barber.behaviour': 'Behaviour', 'barber.onTime': 'On time', 'barber.noShowRate': 'Client no-shows', 'barber.repeat': 'Returning clients',
  'barber.kpis': 'KPIs set for me', 'barber.noKpis': 'No KPIs assigned for this period.', 'barber.met': 'Reached', 'barber.inProgress': 'In progress', 'barber.current': 'Now', 'barber.atLeast': 'At least', 'barber.atMost': 'At most',

  'owner.title': 'My shop', 'owner.none': 'You have no shop yet. Create one from your Account page.', 'owner.pending': 'Your shop is waiting for approval. Clients will see it once it is approved.', 'owner.suspended': 'Your shop is suspended. Contact support.',
  'owner.tabOverview': 'Overview', 'owner.tabServices': 'Services', 'owner.tabBarbers': 'Barbers', 'owner.tabMoney': 'Payouts', 'owner.preview': 'View as client',
  'owner.thisMonth': 'This month', 'owner.revenue': 'Revenue', 'owner.visits': 'Visits', 'owner.vouchers': 'Free visits used', 'owner.vouchersHint': 'used / given', 'owner.barber': 'Barber', 'owner.noShows': 'No-shows', 'owner.rating': 'Rating',
  'owner.loyalty': 'Free-visit program', 'owner.loyaltySub': 'Clients who complete the number of visits below get their next visit free at your shop. You choose whether to offer it.', 'owner.visitsNeeded': 'Visits needed',
  'owner.on': 'On', 'owner.off': 'Off', 'owner.turnOn': 'Turn on', 'owner.turnOff': 'Turn off', 'owner.plan': 'Plan', 'owner.noPlan': 'No paid plan.', 'owner.until': 'until {date}',
  'owner.service': 'Service', 'owner.duration': 'Duration', 'owner.price': 'Price', 'owner.addService': 'Add a service', 'owner.durationMin': 'Minutes', 'owner.priceEgp': 'Price (EGP)', 'owner.add': 'Add',
  'owner.addBarber': 'Add a barber', 'owner.addBarberHint': 'Enter their mobile number. They sign in with it.', 'owner.commissionLabel': 'Barber share (%)', 'owner.commission': '{n}% share',
  'owner.editHours': 'Working hours', 'owner.noHours': 'No working hours yet. Clients cannot book this barber.', 'owner.daysCount': '{n} days', 'owner.from': 'From', 'owner.to': 'To',
  'owner.noPayouts': 'No payouts yet. Online payments are paid out to the shop after visits are completed.', 'owner.period': 'Period', 'owner.gross': 'Gross', 'owner.fee': 'Fee', 'owner.net': 'Net', 'owner.status': 'Status',

  'admin.title': 'Admin', 'admin.tabOverview': 'Overview', 'admin.tabShops': 'Shops', 'admin.tabKpis': 'KPIs', 'admin.tabFinance': 'Finance', 'admin.thisMonth': 'This month', 'admin.bookings': 'Bookings',
  'admin.completedN': '{n} completed', 'admin.cancelledN': '{n} cancelled', 'admin.topBarbers': 'Top barbers', 'admin.noData': 'Nothing to show yet.', 'admin.shop': 'Shop', 'admin.owner': 'Owner', 'admin.noShops': 'No shops yet.',
  'admin.approve': 'Approve', 'admin.suspend': 'Suspend', 'admin.feature30': 'Feature 30 days', 'admin.unfeature': 'Remove featured',
  'admin.newKpi': 'New KPI', 'admin.metric': 'Metric', 'admin.goal': 'Goal', 'admin.create': 'Create', 'admin.assignKpi': 'Assign a target', 'admin.target': 'Target', 'admin.for': 'For', 'admin.allBarbers': 'All barbers', 'admin.assign': 'Assign', 'admin.assigned': 'Assigned to {n} barber(s).', 'admin.kpiProgress': 'KPI progress',
  'admin.collected': 'Collected', 'admin.refunded': 'Refunded', 'admin.fees': 'Platform fees', 'admin.owed': 'Owed to shops', 'admin.owedHint': 'pending payouts', 'admin.needsRefund': 'Payments to refund', 'admin.refund': 'Refund',
  'admin.generatePayouts': 'Create payouts', 'admin.generateHint': 'Groups online-paid completed visits per shop. Each visit is paid out once.', 'admin.feePct': 'Platform fee (%)', 'admin.generate': 'Create payouts', 'admin.payoutsCreated': '{n} payout(s) created.', 'admin.payouts': 'Payouts', 'admin.markPaid': 'Mark paid',

  'err.server_error': 'Something went wrong. Please check your input and try again.', 'err.network_error': 'Cannot reach the server. Check your connection.', 'err.unauthorized': 'Please sign in again.', 'err.Unauthorized': 'Please sign in again.', 'err.Forbidden': 'You do not have access to this.',
  'err.invalid_phone': 'Enter a valid Egyptian mobile number, for example 01012345678.', 'err.invalid_code': 'That code is wrong or expired.', 'err.invalid_input': 'Check the number and password.', 'err.invalid_credentials': 'The number or password is wrong.', 'err.phone_taken': 'This number already has an account. Sign in instead.', 'err.weak_password': 'Use a password of at least 8 characters.', 'err.too_many_attempts': 'Too many wrong tries. Wait 15 minutes and try again.', 'err.wrong_password': 'The current password is wrong.', 'err.too_many_requests': 'Too many codes requested. Try again in a few minutes.', 'err.suspended': 'This account is suspended.',
  'err.slot_taken': 'Someone just booked that time. Pick another one.', 'err.outside_working_hours': 'That time is outside the barber’s working hours.', 'err.start_in_past': 'That time has already passed.', 'err.invalid_services': 'Some services are no longer available.',
  'err.barber_not_found': 'This barber is not available.', 'err.shop_not_active': 'This shop is not open for booking.', 'err.invalid_voucher': 'This free visit cannot be used here.', 'err.invalid_promo': 'This promo code is not valid.', 'err.promo_exhausted': 'This promo code has been fully used.',
  'err.promo_already_used': 'You already used this promo code.', 'err.voucher_and_promo_cannot_combine': 'A free visit cannot be combined with a promo code.', 'err.cannot_cancel': 'This booking can no longer be cancelled.', 'err.already_started': 'This visit has already started.',
  'err.visit_not_completed': 'The visit is not completed yet.', 'err.already_reviewed': 'You already reviewed this visit.', 'err.already_confirmed': 'You already confirmed this visit.', 'err.barber_limit_reached': 'Your plan allows no more barbers.',
  'err.payment_provider_unavailable': 'Online payment is unavailable right now. Please try again or pay at the shop.', 'err.online_payments_unavailable': 'Online payment is not available yet. Please pay at the shop.', 'err.visit_not_started_yet': 'The visit time has not arrived yet.',
  'err.invalid_hours': 'Check the working hours.', 'err.invalid_service': 'Check the service details.',
};

const ar = {
  skip: 'انتقل إلى المحتوى', loading: 'جاري التحميل…', retry: 'حاول تاني', save: 'حفظ', noReviews: 'لا توجد تقييمات بعد',
  brand: 'احلقلي', footer: 'احلقلي · حجز الحلاقين في مصر',
  'nav.shops': 'محلات الحلاقة', 'nav.bookings': 'حجوزاتي', 'nav.account': 'حسابي', 'nav.barber': 'شغلي', 'nav.owner': 'محلي', 'nav.admin': 'الإدارة', 'nav.login': 'تسجيل الدخول', 'nav.logout': 'تسجيل الخروج',
  'role.client': 'عميل', 'role.barber': 'حلاق', 'role.owner': 'صاحب محل', 'role.admin': 'مدير',
  'status.pending_payment': 'في انتظار الدفع', 'status.booked': 'محجوز', 'status.in_service': 'جاري الخدمة', 'status.completed': 'مكتمل', 'status.cancelled': 'ملغي', 'status.no_show': 'لم يحضر',
  'shopStatus.active': 'نشط', 'shopStatus.pending': 'في انتظار الموافقة', 'shopStatus.suspended': 'موقوف',
  'payout.pending': 'قيد الدفع', 'payout.paid': 'تم الدفع',
  'day.0': 'الأحد', 'day.1': 'الإثنين', 'day.2': 'الثلاثاء', 'day.3': 'الأربعاء', 'day.4': 'الخميس', 'day.5': 'الجمعة', 'day.6': 'السبت',
  'metric.completed_visits': 'الزيارات المكتملة', 'metric.avg_rating': 'متوسط التقييم', 'metric.on_time_rate': 'الالتزام بالمواعيد (%)', 'metric.no_show_rate': 'نسبة عدم الحضور (%)', 'metric.repeat_client_rate': 'نسبة العملاء العائدين (%)', 'metric.revenue': 'الإيراد (بالقروش)',

  'login.title': 'تسجيل الدخول', 'login.sub': 'استخدم رقم موبايلك المصري. هنبعتلك كود.', 'login.phone': 'رقم الموبايل', 'login.phoneHint': 'مثال: 01012345678',
  'login.sendCode': 'إرسال الكود', 'login.sent': 'بعتنا كود من 6 أرقام على {phone}.', 'login.code': 'الكود', 'login.name': 'اسمك', 'login.nameHint': 'اختياري. بيظهر للحلاقين والمحلات.',
  'login.referral': 'كود دعوة من صديق', 'login.referralHint': 'اختياري. للحسابات الجديدة فقط.', 'login.verify': 'دخول', 'login.changeNumber': 'استخدم رقماً آخر',

  'auth.signIn': 'تسجيل الدخول', 'auth.signUp': 'حساب جديد', 'auth.createAccount': 'إنشاء الحساب', 'auth.loginTitle': 'أهلاً بيك تاني', 'auth.loginSub': 'ادخل برقم موبايلك وكلمة السر.',
  'auth.registerTitle': 'اعمل حسابك', 'auth.registerSub': 'أقل من دقيقة. من غير أكواد ومن غير انتظار.', 'auth.password': 'كلمة السر', 'auth.passwordHint': '{n} حروف أو أرقام على الأقل.',
  'auth.confirm': 'تأكيد كلمة السر', 'auth.mismatch': 'كلمتين السر مش زي بعض.', 'auth.show': 'إظهار', 'auth.hide': 'إخفاء',
  'auth.noAccount': 'أول مرة على احلقلي؟', 'auth.haveAccount': 'عندك حساب؟',
  'auth.sideTitle': 'حلاقك، في الميعاد اللي يناسبك.', 'auth.point1': 'لاقي محلات قريبة منك', 'auth.point2': 'اختار الحلاق والميعاد الفاضي', 'auth.point3': 'اجمع زيارات مجانية',
  'account.password': 'كلمة السر', 'account.passwordSet': 'غيّر كلمة السر اللي بتدخل بيها.', 'account.passwordNone': 'حط كلمة سر عشان تدخل برقمك وكلمة السر.',
  'account.currentPassword': 'كلمة السر الحالية', 'account.newPassword': 'كلمة السر الجديدة', 'account.savePassword': 'حفظ كلمة السر', 'account.passwordSaved': 'تم حفظ كلمة السر.',

  'home.title': 'ابحث عن حلاق قريب منك', 'home.sub': 'اختر المحل والحلاق واحجز ميعادك في خطوات بسيطة.', 'home.city': 'المدينة', 'home.cityPlaceholder': 'كل المدن',
  'home.radius': 'المسافة', 'home.km': '{n} كم', 'home.useLocation': 'استخدم موقعي', 'home.located': 'نستخدم موقعك', 'home.defaultArea': 'نعرض المحلات القريبة من وسط القاهرة. شارك موقعك لنعرض الأقرب إليك.',
  'home.noGeo': 'المتصفح لا يدعم مشاركة الموقع.', 'home.geoDenied': 'لم تتم مشاركة الموقع. نعرض وسط القاهرة.', 'home.empty': 'لا توجد محلات هنا حتى الآن. جرّب مسافة أكبر.',
  'home.featured': 'مميز', 'home.count': '{n} محل', 'home.widen': 'ابحث لحد 50 كم', 'home.away': 'على بعد {n} كم',

  'shop.openMap': 'افتح في الخريطة', 'shop.loyaltyOn': 'كل زيارة رقم {n} مجانية', 'shop.progress': '{n} من {total} زيارات', 'shop.voucherReady': 'عندك زيارة مجانية هنا. اخترها وانت بتحجز.',
  'shop.nameAr': 'الاسم (بالعربية)', 'shop.nameEn': 'الاسم (بالإنجليزية)', 'shop.address': 'العنوان', 'shop.lat': 'خط العرض', 'shop.lng': 'خط الطول',

  'book.step1': '1. اختر الخدمات', 'book.step2': '2. اختر الحلاق', 'book.step3': '3. اختر الميعاد', 'book.step4': '4. تأكيد الحجز',
  'book.noServices': 'المحل لم يضف خدمات بعد.', 'book.noBarbers': 'لا يوجد حلاقون في هذا المحل بعد.', 'book.barber': 'حلاق', 'book.minutes': '{n} دقيقة', 'book.reviews': 'التقييمات',
  'book.date': 'التاريخ', 'book.pickFirst': 'اختر الخدمات والحلاق لتظهر المواعيد الفاضية.', 'book.noSlots': 'لا توجد مواعيد فاضية في هذا اليوم. جرّب يوماً آخر.',
  'book.cash': 'الدفع في المحل', 'book.cashHint': 'كاش بعد الزيارة', 'book.online': 'الدفع أونلاين', 'book.onlineHint': 'كارت أو محفظة. الميعاد محجوز لك 15 دقيقة.',
  'book.promo': 'كود الخصم', 'book.useVoucher': 'استخدم زيارتي المجانية', 'book.useCredits': 'استخدم رصيدي ({amount})', 'book.services': 'الخدمات', 'book.duration': 'المدة', 'book.when': 'الميعاد', 'book.total': 'الإجمالي',
  'book.discountsNote': 'الخصومات بتتطبق عند التأكيد.', 'book.confirm': 'تأكيد الحجز', 'book.loginToBook': 'سجّل الدخول للحجز',
  'book.confirmed': 'تم تأكيد حجزك.', 'book.pendingPayment': 'الميعاد محجوز لك. ادفع خلال 15 دقيقة لتأكيد الحجز.', 'book.payWithin': 'لو الدفع لم يكتمل خلال 15 دقيقة هيتم تحرير الميعاد.',
  'book.payNow': 'ادفع الآن', 'book.viewBookings': 'عرض حجوزاتي', 'book.saved': 'وفّرت {amount}.',

  'bookings.title': 'حجوزاتي', 'bookings.upcoming': 'القادمة', 'bookings.past': 'السابقة', 'bookings.empty': 'ليس لديك حجوزات بعد.', 'bookings.find': 'ابحث عن حلاق', 'bookings.with': 'مع {name}',
  'bookings.cancel': 'إلغاء', 'bookings.confirmCancel': 'تلغي الحجز ده؟', 'admin.confirmSuspend': 'توقف المحل ده؟ مش هيستقبل حجوزات.', 'bookings.cancelled': 'تم إلغاء الحجز.', 'bookings.cancelledRefund': 'تم إلغاء الحجز. هيتم رد المبلغ.',
  'bookings.confirmVisit': 'تأكيد الزيارة', 'bookings.confirmedVisit': 'شكراً على التأكيد.', 'bookings.counted': 'تم احتسابها ضمن زيارتك المجانية: {n} من {total}.', 'bookings.voucherEarned': 'كسبت زيارة مجانية. استخدمها في حجزك القادم.',
  'bookings.review': 'قيّم', 'bookings.rate': 'إزاي كانت زيارتك مع {name}؟', 'bookings.comment': 'أضف تعليقاً (اختياري)', 'bookings.sendReview': 'إرسال التقييم', 'bookings.thanks': 'شكراً على تقييمك.',
  'bookings.rebook': 'احجز تاني', 'bookings.nextFree': 'أقرب مواعيد فاضية', 'bookings.rebooked': 'تم الحجز مرة أخرى.',

  'account.title': 'حسابي', 'account.refer': 'ادعُ صديقاً', 'account.referSub': 'أنت وصديقك كل واحد يحصل على رصيد {amount} بعد أول زيارة له.', 'account.referSubNone': 'شارك الكود مع أصدقائك.',
  'account.copyLink': 'نسخ الرابط', 'account.copied': 'تم النسخ', 'account.referStats': '{joined} انضموا · {rewarded} حصلوا على مكافأة', 'account.credit': 'رصيدك', 'account.creditHint': 'استخدمه وانت بتحجز.',
  'account.loyalty': 'الزيارات المجانية', 'account.noLoyalty': 'المحلات التي تقدم برنامج الزيارة المجانية هيظهر تقدمك هنا.', 'account.paused': 'متوقف', 'account.voucher': 'زيارة مجانية', 'account.voucherUse': 'اضغط للحجز.',
  'account.favourites': 'المفضلة', 'account.openShop': 'عندك محل حلاقة؟', 'account.openShopSub': 'أضف محلك. هيظهر بعد موافقتنا عليه.', 'account.createShop': 'إنشاء المحل', 'account.shopCreated': 'تم إنشاء المحل. هيظهر في "محلي" بعد تحديث الصفحة.',

  'barber.title': 'شغلي', 'barber.schedule': 'الجدول', 'barber.stats': 'الأرباح والمؤشرات', 'barber.noBookings': 'لا توجد حجوزات قادمة.', 'barber.start': 'ابدأ', 'barber.complete': 'إنهاء', 'barber.noShow': 'لم يحضر', 'barber.updated': 'تم التحديث.',
  'barber.range.month': 'هذا الشهر', 'barber.range.30': 'آخر 30 يوم', 'barber.myShare': 'أرباحي', 'barber.ofRevenue': '{pct}% من {amount}', 'barber.freeVisits': '{n} مجانية', 'barber.reviewsCount': '{n} تقييم',
  'barber.daily': 'الإيراد حسب اليوم', 'barber.noEarnings': 'لا توجد زيارات مكتملة في هذه الفترة.', 'barber.behaviour': 'السلوك', 'barber.onTime': 'الالتزام بالمواعيد', 'barber.noShowRate': 'عدم حضور العملاء', 'barber.repeat': 'العملاء العائدون',
  'barber.kpis': 'المؤشرات المطلوبة مني', 'barber.noKpis': 'لا توجد مؤشرات لهذه الفترة.', 'barber.met': 'تحقق', 'barber.inProgress': 'جاري', 'barber.current': 'الآن', 'barber.atLeast': 'على الأقل', 'barber.atMost': 'على الأكثر',

  'owner.title': 'محلي', 'owner.none': 'ليس لديك محل بعد. أنشئ واحداً من صفحة حسابي.', 'owner.pending': 'محلك في انتظار الموافقة. هيظهر للعملاء بعد الموافقة.', 'owner.suspended': 'محلك موقوف. تواصل مع الدعم.',
  'owner.tabOverview': 'نظرة عامة', 'owner.tabServices': 'الخدمات', 'owner.tabBarbers': 'الحلاقون', 'owner.tabMoney': 'المدفوعات', 'owner.preview': 'عرض كعميل',
  'owner.thisMonth': 'هذا الشهر', 'owner.revenue': 'الإيراد', 'owner.visits': 'الزيارات', 'owner.vouchers': 'زيارات مجانية مستخدمة', 'owner.vouchersHint': 'المستخدم / الممنوح', 'owner.barber': 'الحلاق', 'owner.noShows': 'لم يحضروا', 'owner.rating': 'التقييم',
  'owner.loyalty': 'برنامج الزيارة المجانية', 'owner.loyaltySub': 'العميل اللي يكمل عدد الزيارات أدناه تكون زيارته التالية مجانية في محلك. أنت اللي تقرر تقدمه ولا لأ.', 'owner.visitsNeeded': 'عدد الزيارات المطلوبة',
  'owner.on': 'مفعّل', 'owner.off': 'متوقف', 'owner.turnOn': 'تفعيل', 'owner.turnOff': 'إيقاف', 'owner.plan': 'الباقة', 'owner.noPlan': 'لا توجد باقة مدفوعة.', 'owner.until': 'حتى {date}',
  'owner.service': 'الخدمة', 'owner.duration': 'المدة', 'owner.price': 'السعر', 'owner.addService': 'إضافة خدمة', 'owner.durationMin': 'الدقائق', 'owner.priceEgp': 'السعر (جنيه)', 'owner.add': 'إضافة',
  'owner.addBarber': 'إضافة حلاق', 'owner.addBarberHint': 'اكتب رقم موبايله. هيسجل الدخول به.', 'owner.commissionLabel': 'نصيب الحلاق (%)', 'owner.commission': 'نصيب {n}%',
  'owner.editHours': 'مواعيد العمل', 'owner.noHours': 'لا توجد مواعيد عمل. العملاء لا يستطيعون حجز هذا الحلاق.', 'owner.daysCount': '{n} أيام', 'owner.from': 'من', 'owner.to': 'إلى',
  'owner.noPayouts': 'لا توجد مدفوعات بعد. المدفوعات الأونلاين بتتحول للمحل بعد اكتمال الزيارات.', 'owner.period': 'الفترة', 'owner.gross': 'الإجمالي', 'owner.fee': 'العمولة', 'owner.net': 'الصافي', 'owner.status': 'الحالة',

  'admin.title': 'الإدارة', 'admin.tabOverview': 'نظرة عامة', 'admin.tabShops': 'المحلات', 'admin.tabKpis': 'المؤشرات', 'admin.tabFinance': 'المالية', 'admin.thisMonth': 'هذا الشهر', 'admin.bookings': 'الحجوزات',
  'admin.completedN': '{n} مكتملة', 'admin.cancelledN': '{n} ملغية', 'admin.topBarbers': 'أفضل الحلاقين', 'admin.noData': 'لا توجد بيانات بعد.', 'admin.shop': 'المحل', 'admin.owner': 'المالك', 'admin.noShops': 'لا توجد محلات بعد.',
  'admin.approve': 'موافقة', 'admin.suspend': 'إيقاف', 'admin.feature30': 'تمييز 30 يوم', 'admin.unfeature': 'إزالة التمييز',
  'admin.newKpi': 'مؤشر جديد', 'admin.metric': 'المقياس', 'admin.goal': 'الهدف', 'admin.create': 'إنشاء', 'admin.assignKpi': 'تحديد هدف', 'admin.target': 'الهدف', 'admin.for': 'لـ', 'admin.allBarbers': 'كل الحلاقين', 'admin.assign': 'تحديد', 'admin.assigned': 'تم التحديد لعدد {n} حلاق.', 'admin.kpiProgress': 'تقدم المؤشرات',
  'admin.collected': 'المحصّل', 'admin.refunded': 'المسترد', 'admin.fees': 'عمولة المنصة', 'admin.owed': 'مستحق للمحلات', 'admin.owedHint': 'مدفوعات معلقة', 'admin.needsRefund': 'مدفوعات تحتاج استرداد', 'admin.refund': 'استرداد',
  'admin.generatePayouts': 'إنشاء مدفوعات', 'admin.generateHint': 'يجمّع الزيارات المكتملة المدفوعة أونلاين لكل محل. كل زيارة تُدفع مرة واحدة.', 'admin.feePct': 'عمولة المنصة (%)', 'admin.generate': 'إنشاء المدفوعات', 'admin.payoutsCreated': 'تم إنشاء {n} مدفوعات.', 'admin.payouts': 'المدفوعات', 'admin.markPaid': 'تم الدفع',

  'err.server_error': 'حصلت مشكلة. راجع البيانات وحاول تاني.', 'err.network_error': 'مش قادر أوصل للسيرفر. تأكد من الإنترنت.', 'err.unauthorized': 'سجّل الدخول من جديد.', 'err.Unauthorized': 'سجّل الدخول من جديد.', 'err.Forbidden': 'ليس لديك صلاحية.',
  'err.invalid_phone': 'اكتب رقم موبايل مصري صحيح، مثال 01012345678.', 'err.invalid_code': 'الكود غلط أو منتهي.', 'err.invalid_input': 'راجع الرقم وكلمة السر.', 'err.invalid_credentials': 'الرقم أو كلمة السر غلط.', 'err.phone_taken': 'الرقم ده عليه حساب بالفعل. سجّل دخول.', 'err.weak_password': 'كلمة السر لازم تكون 8 حروف على الأقل.', 'err.too_many_attempts': 'محاولات غلط كتير. استنى 15 دقيقة وحاول تاني.', 'err.wrong_password': 'كلمة السر الحالية غلط.', 'err.too_many_requests': 'طلبت أكواد كتير. حاول بعد دقايق.', 'err.suspended': 'هذا الحساب موقوف.',
  'err.slot_taken': 'حد حجز الميعاد ده حالاً. اختر ميعاد تاني.', 'err.outside_working_hours': 'الميعاد ده خارج مواعيد عمل الحلاق.', 'err.start_in_past': 'الميعاد ده عدّى.', 'err.invalid_services': 'بعض الخدمات لم تعد متاحة.',
  'err.barber_not_found': 'الحلاق ده غير متاح.', 'err.shop_not_active': 'المحل ده مش بيستقبل حجوزات.', 'err.invalid_voucher': 'مش ممكن استخدام الزيارة المجانية هنا.', 'err.invalid_promo': 'كود الخصم غير صحيح.', 'err.promo_exhausted': 'كود الخصم اتستخدم بالكامل.',
  'err.promo_already_used': 'استخدمت كود الخصم ده قبل كده.', 'err.voucher_and_promo_cannot_combine': 'الزيارة المجانية مش بتتجمع مع كود خصم.', 'err.cannot_cancel': 'مش ممكن إلغاء الحجز ده دلوقتي.', 'err.already_started': 'الزيارة بدأت بالفعل.',
  'err.visit_not_completed': 'الزيارة لسه ما اكتملتش.', 'err.already_reviewed': 'قيّمت الزيارة دي قبل كده.', 'err.already_confirmed': 'أكدت الزيارة دي قبل كده.', 'err.barber_limit_reached': 'باقتك لا تسمح بإضافة حلاقين أكتر.',
  'err.payment_provider_unavailable': 'الدفع الأونلاين غير متاح حالياً. جرّب تاني أو ادفع في المحل.', 'err.online_payments_unavailable': 'الدفع الأونلاين غير متاح بعد. ادفع في المحل.', 'err.visit_not_started_yet': 'ميعاد الزيارة لسه ما جاش.',
  'err.invalid_hours': 'راجع مواعيد العمل.', 'err.invalid_service': 'راجع بيانات الخدمة.',
};

const DICTS = { en, ar };
const Ctx = createContext(null);
export const useI18n = () => useContext(Ctx);

function initialLang() {
  try { const s = localStorage.getItem(LANG_KEY); if (s === 'ar' || s === 'en') return s; } catch { /* storage blocked */ }
  return 'ar';
}

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(initialLang);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = lang === 'ar' ? 'احلقلي · حجز حلاق' : 'Ehlaqly · Barber booking';
  }, [lang]);

  const setLang = (l) => {
    setLangState(l);
    try { localStorage.setItem(LANG_KEY, l); } catch { /* ignore */ }
  };

  /** t('key', { n: 3 }, 'fallback text'). {n} placeholders are replaced. Missing keys fall back to English, then the fallback, then the key. */
  const t = useCallback((key, vars, fallback) => {
    const s = DICTS[lang][key] ?? en[key] ?? fallback ?? key;
    return vars ? s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`)) : s;
  }, [lang]);

  const value = useMemo(() => ({ lang, setLang, t }), [lang, t]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
