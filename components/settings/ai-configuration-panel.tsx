"use client";

import { useEffect, useState } from "react";
import { Bot, Loader2, Save, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { api } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";

type AiConfigResponse = {
  enabled: boolean;
  model: string;
  hasApiKey: boolean;
  apiKeyLastFour: string | null;
  updatedAt: string | null;
};

export function AiConfigurationPanel() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<AiConfigResponse | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [model, setModel] = useState("gpt-5-mini");
  const [apiKey, setApiKey] = useState("");

  const load = async () => {
    setLoading(true);
    const response = await api.ai.getConfig();
    setLoading(false);
    if (response.error || !response.data) {
      toast({
        title: "Failed to load AI settings",
        description: response.error || "Please try again.",
        variant: "destructive",
      });
      return;
    }

    const payload = response.data as AiConfigResponse;
    setConfig(payload);
    setEnabled(payload.enabled);
    setModel(payload.model || "gpt-5-mini");
  };

  useEffect(() => {
    load();
  }, []);

  const save = async (clearApiKey = false) => {
    setSaving(true);
    const response = await api.ai.updateConfig({
      enabled,
      model,
      apiKey: apiKey || undefined,
      clearApiKey,
    });
    setSaving(false);

    if (response.error || !response.data) {
      toast({
        title: "Failed to save AI settings",
        description: response.error || "Please try again.",
        variant: "destructive",
      });
      return;
    }

    const payload = response.data as AiConfigResponse;
    setConfig(payload);
    setApiKey("");
    setEnabled(payload.enabled);
    setModel(payload.model);
    toast({
      title: "AI settings updated",
      description: "Admin AI assistant configuration has been saved.",
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10 text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading AI settings...
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bot className="h-5 w-5 text-blue-700" />
          AI Assistant Configuration
        </CardTitle>
        <CardDescription>
          Store and manage the ChatGPT API key used for doctor-facing clinical assistance. The key is encrypted before it is stored.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Alert>
          <AlertTitle>Advisory-only design</AlertTitle>
          <AlertDescription>
            AI output is shown as suggestions only. Final medical decisions remain with the doctor.
          </AlertDescription>
        </Alert>

        <Alert className="border-blue-200 bg-blue-50/70">
          <AlertTitle>Activation checklist</AlertTitle>
          <AlertDescription>
            1. Paste a valid API key. 2. Keep AI enabled. 3. Save settings. Doctors will then see AI briefs directly inside patient review, queue consultation, prescriptions, and admissions.
          </AlertDescription>
        </Alert>

        <div className="flex items-center justify-between rounded-lg border p-4">
          <div>
            <p className="font-medium">Enable AI assistant</p>
            <p className="text-sm text-muted-foreground">
              Turn doctor-facing AI insights on or off without affecting existing workflows.
            </p>
          </div>
          <Switch checked={enabled} onCheckedChange={setEnabled} />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label>Model</Label>
            <Select value={model} onValueChange={setModel}>
              <SelectTrigger>
                <SelectValue placeholder="Select model" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="gpt-5-mini">gpt-5-mini</SelectItem>
                <SelectItem value="gpt-4.1-mini">gpt-4.1-mini</SelectItem>
                <SelectItem value="gpt-4.1">gpt-4.1</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Stored API key</Label>
            <div className="rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
              {config?.hasApiKey ? `Configured ••••${config.apiKeyLastFour || "----"}` : "No API key stored"}
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="ai-api-key">New API key</Label>
          <Input
            id="ai-api-key"
            type="password"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder="sk-..."
            autoComplete="off"
          />
          <p className="text-xs text-muted-foreground">
            Leave blank to keep the current key. Save will update the encrypted stored key if a new one is provided.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
          <div className="text-xs text-muted-foreground">
            {config?.updatedAt ? `Last updated ${new Date(config.updatedAt).toLocaleString()}` : "No saved AI configuration yet."}
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => save(true)}
              disabled={saving || !config?.hasApiKey}
            >
              <Trash2 className="mr-2 h-4 w-4" />
              Clear Key
            </Button>
            <Button onClick={() => save(false)} disabled={saving}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Save AI Settings
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
