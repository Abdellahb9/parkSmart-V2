import 'package:flutter/material.dart';
import 'app.dart';

class Inspection extends StatefulWidget {
  final Request request;
  const Inspection(this.request, {super.key});
  @override
  State<Inspection> createState() => _InspectionState();
}

class _InspectionState extends State<Inspection> {
  final plate = TextEditingController();
  List zones = [], history = [];
  int? zone;
  RowData? result, checked;
  bool busy = false;
  @override
  void initState() {
    super.initState();
    load();
  }

  @override
  void dispose() {
    plate.dispose();
    super.dispose();
  }

  Future<void> load() async {
    try {
      final places = await widget.request('places');
      final items = await widget.request('inspections');
      if (mounted)
        setState(() {
          zones = places.where((p) => p['zone'] != null).toList();
          history = items;
        });
    } catch (e) {
      if (mounted) notify(context, errorMessage(e.toString()));
    }
  }

  Future<void> verify({String? qr, bool report = false}) async {
    if (zone == null) {
      notify(context, t('Sélectionnez une zone', 'اختر منطقة'));
      return;
    }
    final body =
        report
            ? checked!
            : {
              'place': zone,
              if (qr != null) 'qr': qr else 'plate': plate.text,
            };
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      busy = true;
      if (!report) result = null;
    });
    try {
      final value = await widget.request(report ? 'report' : 'inspect', body);
      if (!mounted) return;
      if (report) {
        notify(
          context,
          t(
            'Contrôle transmis à l’administration',
            'تم إرسال المراقبة للإدارة',
          ),
        );
        await load();
      }
      if (mounted)
        setState(() {
          result = report ? null : value;
          checked = body;
        });
    } catch (e) {
      if (mounted) notify(context, errorMessage(e.toString()));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final stay = result?['stay'], reason = result?['reason'];
    return RefreshIndicator(
      onRefresh: load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(18),
        children: [
          Text(
            t('Contrôle de rue', 'مراقبة الشارع'),
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: 16),
          DropdownButtonFormField<int>(
            initialValue: zone,
            isExpanded: true,
            decoration: InputDecoration(
              prefixIcon: const Icon(Icons.location_on_outlined),
              labelText: t('Zone observée', 'المنطقة المراقبة'),
            ),
            items:
                zones
                    .map(
                      (p) => DropdownMenuItem<int>(
                        value: p['id'],
                        child: Text(
                          "${p['zone']} · ${name(p)}",
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    )
                    .toList(),
            onChanged:
                busy
                    ? null
                    : (value) => setState(() {
                      zone = value;
                      result = null;
                    }),
          ),
          if (busy) const LinearProgressIndicator(),
          if (result != null)
            Card(
              color:
                  reason == null
                      ? const Color(0xff065f46)
                      : const Color(0xff932e22),
              child: Padding(
                padding: const EdgeInsets.all(18),
                child: DefaultTextStyle(
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 16,
                    height: 1.6,
                    fontFamilyFallback: ['Manrope', 'PlexArabic'],
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Icon(
                        reason == null
                            ? Icons.check_circle
                            : Icons.warning_amber_rounded,
                        size: 36,
                        color: Colors.white,
                      ),
                      Text(
                        reason == null
                            ? t('Session valide', 'جلسة صالحة')
                            : state(reason),
                        style: const TextStyle(
                          fontWeight: FontWeight.w800,
                          fontSize: 22,
                        ),
                      ),
                      Text(result!['plate'], textDirection: TextDirection.ltr),
                      if (stay != null) ...[
                        Text(
                          "${t('Zone', 'المنطقة')} ${stay['zone']} · ${date(stay['ends'])}",
                        ),
                        Text(
                          stay['paid'] == null
                              ? state('unpaid')
                              : t('Payé · simulation', 'مدفوع · محاكاة'),
                        ),
                      ],
                      if (reason != null)
                        FilledButton(
                          onPressed: busy ? null : () => verify(report: true),
                          child: Text(
                            t('Envoyer pour examen', 'إرسال للمراجعة'),
                          ),
                        ),
                      TextButton(
                        style: TextButton.styleFrom(
                          foregroundColor: Colors.white,
                        ),
                        onPressed:
                            busy
                                ? null
                                : () => setState(() {
                                  result = null;
                                  plate.clear();
                                }),
                        child: Text(t('Nouveau contrôle', 'مراقبة جديدة')),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          const SizedBox(height: 12),
          FilledButton.icon(
            onPressed:
                busy || zone == null
                    ? null
                    : () async {
                      final code = await scan(context);
                      if (mounted && code != null) verify(qr: code);
                    },
            icon: const Icon(Icons.qr_code_scanner, size: 30),
            label: Text(t('Scanner le ticket', 'مسح التذكرة')),
          ),
          const SizedBox(height: 16),
          TextField(
            controller: plate,
            enabled: !busy,
            textDirection: TextDirection.ltr,
            textCapitalization: TextCapitalization.characters,
            decoration: InputDecoration(
              labelText: t('Immatriculation', 'رقم اللوحة'),
              prefixIcon: const Icon(Icons.directions_car_outlined),
            ),
            onChanged: (_) => setState(() => result = null),
            onSubmitted: (_) => verify(),
          ),
          const SizedBox(height: 10),
          OutlinedButton(
            onPressed: busy || zone == null ? null : () => verify(),
            child: Text(t('Vérifier la plaque', 'تحقق من اللوحة')),
          ),
          const SizedBox(height: 22),
          Text(
            t('Mes contrôles', 'مراقباتي'),
            style: Theme.of(context).textTheme.titleLarge,
          ),
          if (history.isEmpty)
            Padding(
              padding: const EdgeInsets.all(16),
              child: Text(t('Aucun signalement', 'لا توجد بلاغات')),
            ),
          for (final i in history)
            Card(
              child: ListTile(
                title: Text("${i['plate']} · ${state(i['reason'])}"),
                subtitle: Text("${name(i)} · ${date(i['observed'])}"),
                trailing: Icon(
                  i['reviewed'] == null ? Icons.schedule : Icons.check_circle,
                ),
              ),
            ),
        ],
      ),
    );
  }
}
