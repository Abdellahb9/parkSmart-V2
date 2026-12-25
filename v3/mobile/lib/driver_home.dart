import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'app.dart';

class DriverHome extends StatefulWidget {
  final Request request;
  final VoidCallback logout;
  const DriverHome(this.request, this.logout, {super.key});
  @override
  State<DriverHome> createState() => _DriverHomeState();
}

class _DriverHomeState extends State<DriverHome> {
  final map = MapController();
  final search = TextEditingController();
  DateTime start = DateTime.now(),
      end = DateTime.now().add(const Duration(hours: 1));
  List places = [], stays = [];
  int tab = 0;
  bool loading = false;
  int type = 0;
  bool availableOnly = false;
  String? issue;
  String account = '';
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    storage.read(key: 'driverEmail').then((v) {
      if (mounted) setState(() => account = v ?? '');
    });
  }

  late Timer timer;
  @override
  void initState() {
    super.initState();
    load();
    timer = Timer.periodic(const Duration(seconds: 20), (_) => load());
  }

  @override
  void dispose() {
    timer.cancel();
    map.dispose();
    search.dispose();
    super.dispose();
  }

  Future<void> load() async {
    if (loading) return;
    loading = true;
    if (start.isBefore(DateTime.now())) {
      final duration = end.difference(start);
      if (end.isBefore(DateTime.now())) end = DateTime.now().add(duration);
      start = DateTime.now();
    }
    try {
      final list = await widget.request(
        'places?start=${start.toUtc().toIso8601String()}&end=${end.toUtc().toIso8601String()}',
      );
      final sessions = await widget.request('stays');
      if (mounted)
        setState(() {
          issue = null;
          places = list;
          stays = sessions;
        });
    } catch (e) {
      if (mounted) setState(() => issue = errorMessage(e.toString()));
    } finally {
      loading = false;
    }
  }

  Future<void> chooseTime(bool arrival) async {
    final value = arrival ? start : end;
    final day = await showDatePicker(
      context: context,
      initialDate: value,
      firstDate: DateTime.now(),
      lastDate: DateTime.now().add(const Duration(days: 90)),
    );
    if (day == null || !mounted) return;
    final time = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(value),
    );
    if (time == null || !mounted) return;
    final next = DateTime(day.year, day.month, day.day, time.hour, time.minute);
    if (next.isBefore(DateTime.now().subtract(const Duration(seconds: 45))) ||
        !arrival &&
            (!next.isAfter(start) ||
                next.difference(start) > const Duration(days: 1))) {
      notify(context, errorMessage('time'));
      return;
    }
    setState(() {
      if (arrival) {
        start = next;
        end = next.add(const Duration(hours: 1));
      } else {
        end = next;
      }
    });
    await load();
  }

  Future<void> zone() async {
    final code = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      builder: (_) => const ZonePicker(),
    );
    if (!mounted || code == null) return;
    final number = code.trim().replaceFirst(RegExp(r'^parksmart:zone:'), '');
    final place = places.where((p) => p['zone'] == number).firstOrNull;
    if (place == null) {
      notify(context, errorMessage('missing'));
      return;
    }
    await book(place);
  }

  Future<void> book(RowData place) async {
    if (place['zone'] == null &&
        start.isBefore(DateTime.now().subtract(const Duration(seconds: 45)))) {
      await load();
      if (!mounted) return;
      final latest = places.where((p) => p['id'] == place['id']).firstOrNull;
      if (latest == null) return;
      place = latest;
    }
    final done = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => Booking(place, start, end, widget.request),
    );
    if (!mounted) return;
    if (done == true) setState(() => tab = 1);
    await load();
  }

  Future<void> close(RowData stay) async {
    final cancel = stay['state'] == 'reserved';
    final yes = await showDialog<bool>(
      context: context,
      builder:
          (ctx) => AlertDialog(
            title: Text(
              cancel
                  ? t('Annuler la réservation ?', 'إلغاء الحجز؟')
                  : t('Terminer la session ?', 'إنهاء الجلسة؟'),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx, false),
                child: Text(t('Retour', 'رجوع')),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(ctx, true),
                child: Text(t('Confirmer', 'تأكيد')),
              ),
            ],
          ),
    );
    if (yes != true) return;
    try {
      await widget.request(cancel ? 'cancel' : 'end', {'id': stay['id']});
      await load();
    } catch (e) {
      if (mounted) notify(context, errorMessage(e.toString()));
    }
  }

  String availability(RowData place) =>
      place['zone'] == null
          ? "${place['spaces'].length} ${t('places libres', 'أماكن متاحة')}"
          : "${t('Environ', 'حوالي')} ${place['estimate']} ${t('places', 'أماكن')}";
  Widget browse() {
    final filter = search.text.toLowerCase().trim();
    final visible =
        places.where((p) {
          final street = p['zone'] != null;
          return (type == 0 || (type == 2) == street) &&
              (!availableOnly ||
                  (street ? p['estimate'] > 0 : p['spaces'].isNotEmpty)) &&
              "${p['name']} ${p['arabic']} ${p['zone'] ?? ''}"
                  .toLowerCase()
                  .contains(filter);
        }).toList();
    final surface = Theme.of(context).colorScheme.surface;
    final keyboard = MediaQuery.viewInsetsOf(context).bottom > 0;
    return Stack(
      children: [
        FlutterMap(
          mapController: map,
          options: MapOptions(
            initialCenter: const LatLng(27.1547, -13.199),
            initialZoom: 15,
            onTap: (_, __) => FocusScope.of(context).unfocus(),
          ),
          children: [
            TileLayer(
              urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
              userAgentPackageName: 'com.parksmart.parksmart',
              tileBuilder:
                  (context, tile, _) => ColorFiltered(
                    colorFilter: ColorFilter.mode(
                      dark ? const Color(0xaa101828) : const Color(0x30ffffff),
                      BlendMode.srcATop,
                    ),
                    child: tile,
                  ),
            ),
            MarkerLayer(
              markers: [
                for (final p in visible)
                  Marker(
                    point: LatLng(p['latitude'], p['longitude']),
                    width: 88,
                    height: 48,
                    child: Center(
                      child: Material(
                        elevation: 4,
                        color: p['zone'] == null ? ink : lime,
                        borderRadius: BorderRadius.circular(22),
                        child: InkWell(
                          onTap: () => book(p),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(
                              vertical: 9,
                              horizontal: 11,
                            ),
                            child: Text(
                              "${p['rate']} MAD",
                              textDirection: TextDirection.ltr,
                              style: TextStyle(
                                fontWeight: FontWeight.w800,
                                color: p['zone'] == null ? Colors.white : ink,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ],
        ),
        Positioned(
          top: 10,
          left: 14,
          right: 14,
          child: Column(
            children: [
              Material(
                elevation: 4,
                borderRadius: BorderRadius.circular(16),
                child: TextField(
                  controller: search,
                  onChanged: (_) => setState(() {}),
                  decoration: InputDecoration(
                    prefixIcon: const Icon(Icons.search),
                    hintText: t('Destination ou zone', 'الوجهة أو المنطقة'),
                    suffixIcon:
                        filter.isEmpty
                            ? null
                            : IconButton(
                              onPressed: () {
                                search.clear();
                                setState(() {});
                              },
                              icon: const Icon(Icons.close),
                            ),
                  ),
                ),
              ),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    for (int i = 0; i < 3; i++)
                      Padding(
                        padding: const EdgeInsetsDirectional.only(end: 6),
                        child: ChoiceChip(
                          showCheckmark: false,
                          selectedColor: lime,
                          backgroundColor: surface,
                          labelStyle: TextStyle(
                            color: type == i ? ink : null,
                            fontWeight: FontWeight.bold,
                          ),
                          label: Text(
                            [
                              t('Tout', 'الكل'),
                              t('Parkings', 'مواقف'),
                              t('Rue', 'الشارع'),
                            ][i],
                          ),
                          selected: type == i,
                          onSelected: (_) => setState(() => type = i),
                        ),
                      ),
                    FilterChip(
                      backgroundColor: surface,
                      label: Text(t('Disponibles', 'متاحة')),
                      selected: availableOnly,
                      onSelected: (v) => setState(() => availableOnly = v),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        DraggableScrollableSheet(
          initialChildSize: keyboard ? 0.44 : 0.37,
          minChildSize: .18,
          maxChildSize: .84,
          builder:
              (ctx, controller) => DecoratedBox(
                decoration: BoxDecoration(
                  color: surface,
                  borderRadius: const BorderRadius.vertical(
                    top: Radius.circular(28),
                  ),
                  boxShadow: const [
                    BoxShadow(color: Colors.black12, blurRadius: 22),
                  ],
                ),
                child: ListView(
                  controller: controller,
                  padding: const EdgeInsets.fromLTRB(16, 10, 16, 20),
                  children: [
                    Center(
                      child: Container(
                        width: 42,
                        height: 4,
                        decoration: BoxDecoration(
                          color: Colors.grey.shade400,
                          borderRadius: BorderRadius.circular(8),
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),
                    FilledButton.icon(
                      onPressed: zone,
                      icon: const Icon(Icons.qr_code_scanner),
                      label: Text(
                        t(
                          'Scanner ou saisir la zone',
                          'امسح الرمز أو أدخل المنطقة',
                        ),
                      ),
                    ),
                    Row(
                      children: [
                        for (final first in [true, false])
                          Expanded(
                            child: TextButton(
                              onPressed: () => chooseTime(first),
                              child: Column(
                                children: [
                                  Text(
                                    first
                                        ? t('Arrivée', 'الوصول')
                                        : t('Départ', 'المغادرة'),
                                  ),
                                  Text(
                                    date(
                                      (first ? start : end).toIso8601String(),
                                    ),
                                    textDirection: TextDirection.ltr,
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                      ],
                    ),
                    if (issue != null)
                      TextButton(onPressed: load, child: Text(issue!))
                    else if (places.isEmpty && loading)
                      const LinearProgressIndicator()
                    else if (visible.isEmpty)
                      Text(
                        t(
                          'Aucun résultat. Modifiez vos filtres.',
                          'لا توجد نتائج. غيّر الفلاتر.',
                        ),
                      ),
                    for (final p in visible)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: CircleAvatar(
                          backgroundColor: p['zone'] == null ? ink : lime,
                          child: Icon(
                            p['zone'] == null
                                ? Icons.local_parking
                                : Icons.pin_drop_outlined,
                            color: p['zone'] == null ? lime : ink,
                          ),
                        ),
                        title: Text(
                          name(p),
                          style: const TextStyle(fontWeight: FontWeight.w800),
                        ),
                        subtitle: Text(
                          "${p['zone'] == null ? '' : '${t("Zone", "المنطقة")} ${p["zone"]} · '}${availability(p)}",
                        ),
                        trailing: Text(
                          "${p['rate']} MAD/h",
                          textDirection: TextDirection.ltr,
                        ),
                        onTap: () {
                          FocusScope.of(context).unfocus();
                          map.move(LatLng(p['latitude'], p['longitude']), 16);
                          book(p);
                        },
                      ),
                  ],
                ),
              ),
        ),
        const PositionedDirectional(
          end: 5,
          top: 116,
          child: ColoredBox(
            color: Colors.white,
            child: Text(
              '© OpenStreetMap contributors',
              style: TextStyle(color: ink, fontSize: 10),
            ),
          ),
        ),
      ],
    );
  }

  Widget sessions() {
    final current =
        stays
            .where(
              (s) => ['active', 'reserved', 'overdue'].contains(s['state']),
            )
            .toList()
          ..sort((a, b) => a['starts'].compareTo(b['starts']));
    final past = stays.where((s) => !current.contains(s));
    return RefreshIndicator(
      onRefresh: load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            t('Mes tickets', 'تذاكري'),
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          if (issue != null) TextButton(onPressed: load, child: Text(issue!)),
          if (current.isEmpty)
            Card(
              child: ListTile(
                title: Text(t('Aucun ticket actif', 'لا توجد تذكرة نشطة')),
                trailing: const Icon(Icons.map_outlined),
                onTap: () => setState(() => tab = 0),
              ),
            ),
          for (final s in current)
            Card(
              color: ink,
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: DefaultTextStyle(
                  style: const TextStyle(
                    color: Colors.white,
                    fontFamily: 'Manrope',
                    fontFamilyFallback: ['PlexArabic'],
                    height: 1.6,
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        state(s['state']),
                        style: const TextStyle(
                          color: lime,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      Text(
                        "${name(s)} · ${s['label'] ?? s['zone']}",
                        style: const TextStyle(
                          fontSize: 21,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      Text(s['plate'], textDirection: TextDirection.ltr),
                      Text(
                        "${date(s['starts'])} — ${date(s['ends'])}",
                        textDirection: TextDirection.ltr,
                      ),
                      if (s['state'] == 'active') Countdown(s['ends']),
                      if (s['blocked'])
                        Text(
                          t(
                            'Place occupée. Contactez le personnel.',
                            'المكان مشغول. تواصل مع الموظف.',
                          ),
                        ),
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        child: Center(
                          child: ClipRRect(
                            borderRadius: BorderRadius.circular(14),
                            child: QrImageView(
                              data: s['id'],
                              size: 188,
                              backgroundColor: Colors.white,
                            ),
                          ),
                        ),
                      ),
                      Text(
                        "${s['amount']} MAD · ${s['method'] == 'cash' ? t('Espèces', 'نقداً') : t('Simulation', 'محاكاة')}",
                      ),
                      if (s['paid'] != null)
                        SelectableText(
                          "${t('Reçu', 'إيصال')} · ${date(s['paid'])} · ${s['id']}",
                          style: const TextStyle(
                            color: Colors.white70,
                            fontSize: 12,
                          ),
                        ),
                      if (s['state'] == 'reserved' ||
                          s['state'] == 'active' && s['zone'] != null)
                        TextButton(
                          style: TextButton.styleFrom(foregroundColor: lime),
                          onPressed: () => close(s),
                          child: Text(
                            s['state'] == 'reserved'
                                ? t('Annuler la réservation', 'إلغاء الحجز')
                                : t('Terminer', 'إنهاء'),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          const SizedBox(height: 20),
          Text(
            t('Historique', 'السجل'),
            style: Theme.of(context).textTheme.titleLarge,
          ),
          if (past.isEmpty)
            Text(t('Aucune session passée', 'لا توجد جلسات سابقة')),
          for (final s in past)
            Card(
              child: ExpansionTile(
                title: Text(name(s)),
                subtitle: Text("${date(s['starts'])} · ${state(s['state'])}"),
                children: [
                  ListTile(
                    title: Text(
                      "${s['plate']} · ${s['amount']} MAD",
                      textDirection: TextDirection.ltr,
                    ),
                    subtitle: SelectableText(
                      "${s['paid'] != null && s['state'] != 'cancelled' ? t('Reçu', 'إيصال') : state(s['state'])} · ${s['id']}",
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget profile() => ListView(
    padding: const EdgeInsets.all(20),
    children: [
      Text(
        t('Mon profil', 'ملفي'),
        style: Theme.of(context).textTheme.headlineSmall,
      ),
      Card(
        child: ListTile(
          leading: const Icon(Icons.person_outline),
          title: Text(t('Conducteur', 'السائق')),
          subtitle: Text(account, textDirection: TextDirection.ltr),
        ),
      ),
      Card(
        child: ListTile(
          leading: const Icon(Icons.receipt_long_outlined),
          title: Text(t('Tickets et reçus', 'التذاكر والإيصالات')),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => setState(() => tab = 1),
        ),
      ),
      Card(
        child: ListTile(
          leading: const Icon(Icons.logout),
          title: Text(t('Déconnexion', 'تسجيل الخروج')),
          onTap: widget.logout,
        ),
      ),
    ],
  );
  @override
  Widget build(BuildContext context) => Column(
    children: [
      Expanded(
        child: IndexedStack(
          index: tab,
          children: [browse(), sessions(), profile()],
        ),
      ),
      NavigationBar(
        selectedIndex: tab,
        onDestinationSelected: (i) {
          setState(() => tab = i);
          load();
        },
        destinations: [
          NavigationDestination(
            icon: const Icon(Icons.map_outlined),
            label: t('Carte', 'الخريطة'),
          ),
          NavigationDestination(
            icon: const Icon(Icons.confirmation_number_outlined),
            label: t('Tickets', 'التذاكر'),
          ),
          NavigationDestination(
            icon: const Icon(Icons.person_outline),
            label: t('Profil', 'ملفي'),
          ),
        ],
      ),
    ],
  );
}

class Countdown extends StatelessWidget {
  final String end;
  const Countdown(this.end, {super.key});
  @override
  Widget build(BuildContext context) => StreamBuilder<int>(
    stream: Stream.periodic(const Duration(seconds: 1), (n) => n),
    builder: (_, snapshot) {
      final remaining = DateTime.parse(end).difference(DateTime.now());
      String two(int value) => value.toString().padLeft(2, '0');
      return Text(
        remaining.isNegative
            ? state('expired')
            : "${two(remaining.inHours)}:${two(remaining.inMinutes % 60)}:${two(remaining.inSeconds % 60)}",
        textDirection: TextDirection.ltr,
        style: const TextStyle(
          color: lime,
          fontSize: 30,
          fontWeight: FontWeight.w800,
        ),
      );
    },
  );
}

class ZonePicker extends StatefulWidget {
  const ZonePicker({super.key});
  @override
  State<ZonePicker> createState() => _ZonePickerState();
}

class _ZonePickerState extends State<ZonePicker> {
  final code = TextEditingController();
  @override
  void dispose() {
    code.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(
      20,
      24,
      20,
      24 + MediaQuery.viewInsetsOf(context).bottom,
    ),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        FilledButton.icon(
          onPressed: () async {
            final value = await scan(context);
            if (mounted && value != null) Navigator.pop(context, value);
          },
          icon: const Icon(Icons.qr_code_scanner),
          label: Text(t('Scanner le panneau', 'مسح اللوحة')),
        ),
        const SizedBox(height: 16),
        TextField(
          controller: code,
          keyboardType: TextInputType.number,
          decoration: InputDecoration(
            labelText: t('Numéro de zone', 'رقم المنطقة'),
          ),
        ),
        const SizedBox(height: 12),
        OutlinedButton(
          onPressed: () => Navigator.pop(context, code.text),
          child: Text(t('Continuer', 'متابعة')),
        ),
      ],
    ),
  );
}

class Booking extends StatefulWidget {
  final RowData place;
  final DateTime start, end;
  final Request request;
  const Booking(this.place, this.start, this.end, this.request, {super.key});
  @override
  State<Booking> createState() => _BookingState();
}

class _BookingState extends State<Booking> {
  final plate = TextEditingController();
  int? space;
  int minutes = 60;
  String method = 'online';
  bool busy = false;
  bool review = false;
  String? failure;
  bool get street => widget.place['zone'] != null;
  @override
  void dispose() {
    plate.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    setState(() => busy = true);
    try {
      await widget.request('book', {
        'plate': plate.text,
        'place': widget.place['id'],
        'method': method,
        if (street)
          'minutes': minutes
        else ...{
          'space': space,
          'start': widget.start.toUtc().toIso8601String(),
          'end': widget.end.toUtc().toIso8601String(),
        },
      });
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        setState(() {
          failure = errorMessage(e.toString());
          busy = false;
        });
        if (e == 'taken') {
          notify(context, failure!);
          Navigator.pop(context, false);
        }
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.place;
    final hours =
        street
            ? minutes / 60
            : widget.end.difference(widget.start).inMilliseconds / 3600000;
    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(
        20,
        24,
        20,
        24 + MediaQuery.viewInsetsOf(context).bottom,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(name(p), style: Theme.of(context).textTheme.headlineSmall),
          Text(
            "${p['rate']} MAD/h · ${street ? "${t('Zone', 'المنطقة')} ${p['zone']}" : "${date(widget.start.toIso8601String())} — ${date(widget.end.toIso8601String())}"}",
          ),
          const SizedBox(height: 18),
          if (review) ...[
            ListTile(
              leading: const Icon(Icons.directions_car),
              title: Text(plate.text, textDirection: TextDirection.ltr),
              subtitle: Text(
                street
                    ? "${minutes ~/ 60} h"
                    : p['spaces'].firstWhere((s) => s['id'] == space)['label'],
              ),
            ),
            ListTile(
              leading: const Icon(Icons.wallet_outlined),
              title: Text(
                method == 'cash'
                    ? t('Espèces à la sortie', 'نقداً عند الخروج')
                    : t('Paiement simulé', 'دفع تجريبي'),
              ),
            ),
            TextButton(
              onPressed: busy ? null : () => setState(() => review = false),
              child: Text(t('Modifier', 'تعديل')),
            ),
          ] else ...[
            if (street)
              DropdownButtonFormField<int>(
                isExpanded: true,
                initialValue: minutes,
                decoration: InputDecoration(labelText: t('Durée', 'المدة')),
                items: [
                  for (final n in [60, 120, 180, 240, 480, 720, 1440])
                    DropdownMenuItem(value: n, child: Text("${n ~/ 60} h")),
                ],
                onChanged: (n) => setState(() => minutes = n!),
              )
            else ...[
              Text(t('Choisir une place', 'اختر مكاناً')),
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  for (final sp in p['spaces'])
                    ChoiceChip(
                      selectedColor: lime,
                      showCheckmark: false,
                      labelStyle: TextStyle(
                        fontWeight: FontWeight.bold,
                        color: space == sp['id'] ? ink : null,
                      ),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(7),
                      ),
                      padding: const EdgeInsets.symmetric(
                        vertical: 16,
                        horizontal: 6,
                      ),
                      label: Text(sp['label']),
                      selected: space == sp['id'],
                      onSelected: (_) => setState(() => space = sp['id']),
                    ),
                ],
              ),
              if (p['spaces'].isEmpty) Text(errorMessage('taken')),
            ],
            const SizedBox(height: 16),
            TextField(
              controller: plate,
              textDirection: TextDirection.ltr,
              textCapitalization: TextCapitalization.characters,
              decoration: InputDecoration(
                labelText: t('Immatriculation', 'رقم اللوحة'),
              ),
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              isExpanded: true,
              initialValue: method,
              items: [
                DropdownMenuItem(
                  value: 'online',
                  child: Text(
                    t('En ligne · simulation', 'عبر الإنترنت · محاكاة'),
                  ),
                ),
                if (!street)
                  DropdownMenuItem(
                    value: 'cash',
                    child: Text(t('Espèces à la sortie', 'نقداً عند الخروج')),
                  ),
              ],
              onChanged: (v) => setState(() => method = v!),
            ),
            const SizedBox(height: 18),
          ],
          if (failure != null)
            Text(
              failure!,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          FilledButton(
            onPressed:
                busy || !street && space == null
                    ? null
                    : review
                    ? submit
                    : () {
                      setState(() {
                        review = plate.text.trim().length >= 2;
                        failure = review ? null : errorMessage('invalid');
                      });
                    },
            child: Text(
              "${!review
                  ? t('Continuer', 'متابعة')
                  : street
                  ? t('Démarrer', 'ابدأ')
                  : t('Réserver', 'احجز')} · ${hours.ceil() * p['rate']} MAD",
            ),
          ),
        ],
      ),
    );
  }
}
