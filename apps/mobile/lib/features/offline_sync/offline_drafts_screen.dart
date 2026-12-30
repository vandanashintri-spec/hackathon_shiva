import 'package:flutter/material.dart';

enum DraftSyncStatus { pending, synced, failed }

class DraftListItem {
  const DraftListItem({required this.id, required this.registration,
    required this.checkpost, required this.updatedAt, required this.status});
  final String id;
  final String registration;
  final String checkpost;
  final DateTime updatedAt;
  final DraftSyncStatus status;
}

class OfflineDraftsScreen extends StatefulWidget {
  const OfflineDraftsScreen({super.key, required this.items,
    required this.onView, required this.onEdit, required this.onDelete,
    required this.onRetry, required this.onSyncNow});
  final List<DraftListItem> items;
  final ValueChanged<DraftListItem> onView, onEdit, onDelete, onRetry;
  final VoidCallback onSyncNow;
  @override
  State<OfflineDraftsScreen> createState() => _OfflineDraftsScreenState();
}

class _OfflineDraftsScreenState extends State<OfflineDraftsScreen> {
  DraftSyncStatus? filter;
  static const navy = Color(0xff142b4a);
  static const steel = Color(0xff315a80);
  static const ice = Color(0xffdceaf5);
  Color color(DraftSyncStatus status) => switch (status) {
    DraftSyncStatus.pending => steel,
    DraftSyncStatus.synced => const Color(0xff237a45),
    DraftSyncStatus.failed => const Color(0xffb3261e),
  };
  String label(DraftSyncStatus status) => switch (status) {
    DraftSyncStatus.pending => 'Pending Sync',
    DraftSyncStatus.synced => 'Synced',
    DraftSyncStatus.failed => 'Sync Failed',
  };
  Future<void> delete(DraftListItem item) async {
    final confirmed = await showDialog<bool>(context: context, builder: (context) =>
      AlertDialog(title: const Text('Delete draft?'),
        content: Text('Delete the local draft for ${item.registration}?'),
        actions: [TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(context, true), child: const Text('Delete'))]));
    if (confirmed == true && mounted) widget.onDelete(item);
  }
  @override
  Widget build(BuildContext context) {
    final visible = widget.items.where((item) => filter == null || item.status == filter).toList();
    int count(DraftSyncStatus status) => widget.items.where((item) => item.status == status).length;
    return Scaffold(backgroundColor: const Color(0xfff5f7fa),
      appBar: AppBar(title: const Text('Offline Drafts'), backgroundColor: navy, foregroundColor: Colors.white),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Card(child: Padding(padding: const EdgeInsets.all(16), child: Wrap(spacing: 16, runSpacing: 12, children: [
          Text('Total ${widget.items.length}'), Text('Pending ${count(DraftSyncStatus.pending)}'),
          Text('Synced ${count(DraftSyncStatus.synced)}'), Text('Failed ${count(DraftSyncStatus.failed)}'),
        ]))),
        FilledButton.icon(onPressed: widget.onSyncNow, icon: const Icon(Icons.sync), label: const Text('Sync Now')),
        const SizedBox(height: 12),
        Wrap(spacing: 8, children: [null, ...DraftSyncStatus.values].map((status) =>
          ChoiceChip(label: Text(status == null ? 'All Drafts' : label(status)), selected: filter == status,
            onSelected: (_) => setState(() => filter = status))).toList()),
        const SizedBox(height: 12),
        if (visible.isEmpty) const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('No drafts to display.'))),
        for (final item in visible) Card(child: Padding(padding: const EdgeInsets.all(16), child: Column(
          crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(item.registration, style: Theme.of(context).textTheme.titleLarge),
            Text('${item.checkpost} · ${item.updatedAt.toLocal().toString().split('.').first}'),
            Text('Inspection ID: ${item.id}'),
            Chip(label: Text(label(item.status), style: TextStyle(color: color(item.status))), backgroundColor: ice),
            Wrap(children: [TextButton(onPressed: () => widget.onView(item), child: const Text('View')),
              if (item.status != DraftSyncStatus.synced) ...[
                TextButton(onPressed: () => widget.onEdit(item), child: const Text('Edit')),
                TextButton(onPressed: () => delete(item), child: const Text('Delete')),
                TextButton(onPressed: () => widget.onRetry(item), child: const Text('Retry')),
              ]]),
          ]))),
      ]));
  }
}
