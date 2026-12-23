"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import type { DrillOrder, DrillScope } from "@/store/drill";

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  autoNext: boolean;
  onChangeAutoNext: (v: boolean) => void;
  order: DrillOrder;
  onChangeOrder: (v: DrillOrder) => void;
  scope: DrillScope;
  onChangeScope: (v: DrillScope) => void;
  onResetProgress: () => void;
  wrongCount: number;
  onOpenWrongBook: () => void;
};

const SCOPE_OPTIONS: { value: DrillScope; label: string }[] = [
  { value: "all", label: "全部题目" },
  { value: "undone", label: "只练未做" },
  { value: "wrong", label: "只练错题" },
  { value: "favorite", label: "只练收藏" },
];

export function DrillSettingsDialog({
  open,
  onOpenChange,
  autoNext,
  onChangeAutoNext,
  order,
  onChangeOrder,
  scope,
  onChangeScope,
  onResetProgress,
  wrongCount,
  onOpenWrongBook,
}: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>练习设置</DialogTitle>
          <DialogDescription>出题顺序、练习范围、错题本与快捷键说明</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          <div className="space-y-2">
            <div className="text-sm text-muted-foreground">出题顺序（切换将重新开始本轮）</div>
            <RadioGroup
              className="flex items-center gap-4"
              value={order}
              onValueChange={(v) => onChangeOrder(v as DrillOrder)}
            >
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="sequential" id="drill-order-seq" />
                <Label htmlFor="drill-order-seq">顺序</Label>
              </div>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="random" id="drill-order-rand" />
                <Label htmlFor="drill-order-rand">随机</Label>
              </div>
            </RadioGroup>
          </div>
          <div className="space-y-2">
            <div className="text-sm text-muted-foreground">练习范围（切换将开始新一轮）</div>
            <div className="grid grid-cols-2 gap-2">
              {SCOPE_OPTIONS.map((opt) => (
                <Button
                  key={opt.value}
                  size="sm"
                  variant={scope === opt.value ? "default" : "outline"}
                  onClick={() => onChangeScope(opt.value)}
                >
                  {opt.label}
                </Button>
              ))}
            </div>
            <div className="text-xs text-muted-foreground">
              未做 = 本轮尚未判题的题目；错题 = 本轮答错或错题本中的题；收藏 = 已星标的题。
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="drill-auto-next"
              checked={autoNext}
              onCheckedChange={(v) => onChangeAutoNext(!!v)}
            />
            <Label htmlFor="drill-auto-next">答对后自动进入下一题</Label>
          </div>
          <div className="space-y-2">
            <div className="text-sm text-muted-foreground">错题本</div>
            <div className="text-sm">答错自动收录；答对后自动移出错题本</div>
            <Button variant="outline" size="sm" onClick={onOpenWrongBook}>
              查看错题本{wrongCount > 0 ? `（${wrongCount} 题）` : ""}
            </Button>
          </div>
          <div className="space-y-2">
            <div className="text-sm text-muted-foreground">练习进度</div>
            <Button variant="outline" size="sm" onClick={onResetProgress}>
              重新开始本轮练习
            </Button>
          </div>
          <Separator />
          <div className="space-y-2 text-sm">
            <div className="text-muted-foreground">快捷键</div>
            <div className="flex items-center justify-between">
              <span>上一题 / 下一题</span>
              <code className="px-2 py-0.5 rounded border bg-muted">← / →</code>
            </div>
            <div className="flex items-center justify-between">
              <span>选择 / 切换选项（单选/多选）</span>
              <code className="px-2 py-0.5 rounded border bg-muted">1-9</code>
            </div>
            <div className="flex items-center justify-between">
              <span>严格选择（多选，仅该项）</span>
              <code className="px-2 py-0.5 rounded border bg-muted">Shift 或 Cmd（macOS） + 1-9</code>
            </div>
            <div className="flex items-center justify-between">
              <span>提交判题 / 答对后下一题</span>
              <code className="px-2 py-0.5 rounded border bg-muted">Enter</code>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
