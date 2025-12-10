import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

export const usePartnerSso = () => {
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();

  const initiatePartnerSso = async (courseId: string) => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('partner-sso', {
        body: { courseId },
      });

      if (error) throw error;

      if (data?.url) {
        window.location.href = data.url;
      } else {
        throw new Error('No redirect URL returned');
      }
    } catch (error) {
      console.error('SSO Error:', error);
      toast({
        title: "Connection Error",
        description: "Failed to connect to partner provider. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return { initiatePartnerSso, isLoading };
};
