/**
 * Custom hook for data fetching with loading, error, and cache support
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiClient, type ApiResponse } from '@/lib/api-client';

interface UseApiOptions {
    enabled?: boolean;
    refetchInterval?: number;
    onSuccess?: (data: any) => void;
    onError?: (error: string) => void;
}

interface UseApiResult<T> {
    data: T | null;
    error: string | null;
    isLoading: boolean;
    isError: boolean;
    refetch: () => Promise<void>;
    mutate: (newData: T) => void;
}

/**
 * Hook for fetching data from API
 */
export function useApi<T>(
    fetcher: () => Promise<ApiResponse<T>>,
    options: UseApiOptions = {}
): UseApiResult<T> {
    const fetcherRef = useRef(fetcher);
    const optionsRef = useRef(options);
    const dataRef = useRef<T | null>(null);

    const [data, setData] = useState<T | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(options.enabled ?? true);
    const isMountedRef = useRef(true);
    const refetchIntervalRef = useRef<NodeJS.Timeout | null>(null);
    const inFlightRef = useRef(false);

    const { enabled = true, refetchInterval } = options;

    useEffect(() => {
        fetcherRef.current = fetcher;
    }, [fetcher]);

    useEffect(() => {
        optionsRef.current = options;
    }, [options]);

    useEffect(() => {
        dataRef.current = data;
    }, [data]);

    const fetchData = useCallback(async () => {
        const currentOptions = optionsRef.current;
        const {
            enabled = true,
            onSuccess,
            onError,
        } = currentOptions;

        if (!enabled) return;
        if (inFlightRef.current) return;

        inFlightRef.current = true;
        setIsLoading((prev) => prev || dataRef.current === null);
        setError(null);

        try {
            const response = await fetcherRef.current();

            if (response.error) {
                setError(response.error);
                setData(null);
                onError?.(response.error);
            } else if (response.data) {
                setData(response.data);
                setError(null);
                onSuccess?.(response.data);
            }
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'An error occurred';
            setError(errorMessage);
            setData(null);
            onError?.(errorMessage);
        } finally {
            inFlightRef.current = false;
            setIsLoading(false);
        }
    }, []);

    // Initial fetch
    useEffect(() => {
        fetchData();
    }, [fetchData]);

    // Refetch interval
    useEffect(() => {
        if (refetchInterval && enabled) {
            refetchIntervalRef.current = setInterval(() => {
                fetchData();
            }, refetchInterval);

            return () => {
                if (refetchIntervalRef.current) {
                    clearInterval(refetchIntervalRef.current);
                }
            };
        }
    }, [refetchInterval, enabled, fetchData]);

    // Cleanup on unmount
    useEffect(() => {
        return () => {
            isMountedRef.current = false;
            if (refetchIntervalRef.current) {
                clearInterval(refetchIntervalRef.current);
            }
        };
    }, []);

    const refetch = useCallback(async () => {
        await fetchData();
    }, [fetchData]);

    const mutate = useCallback((newData: T) => {
        setData(newData);
    }, []);

    return {
        data,
        error,
        isLoading,
        isError: error !== null,
        refetch,
        mutate,
    };
}

/**
 * Hook for mutations (POST, PATCH, DELETE)
 */
interface UseMutationOptions<T, V> {
    onSuccess?: (data: T) => void;
    onError?: (error: string) => void;
    onSettled?: () => void;
}

interface UseMutationResult<T, V> {
    mutate: (variables: V) => Promise<void>;
    mutateAsync: (variables: V) => Promise<T | null>;
    data: T | null;
    error: string | null;
    isLoading: boolean;
    isError: boolean;
    isSuccess: boolean;
    reset: () => void;
}

export function useMutation<T, V>(
    mutationFn: (variables: V) => Promise<ApiResponse<T>>,
    options: UseMutationOptions<T, V> = {}
): UseMutationResult<T, V> {
    const { onSuccess, onError, onSettled } = options;

    const [data, setData] = useState<T | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [isSuccess, setIsSuccess] = useState<boolean>(false);

    const mutateAsync = useCallback(
        async (variables: V): Promise<T | null> => {
            setIsLoading(true);
            setError(null);
            setIsSuccess(false);

            try {
                const response = await mutationFn(variables);

                if (response.error) {
                    setError(response.error);
                    setData(null);
                    setIsSuccess(false);
                    onError?.(response.error);
                    return null;
                } else if (response.data) {
                    setData(response.data);
                    setError(null);
                    setIsSuccess(true);
                    onSuccess?.(response.data);
                    return response.data;
                }

                return null;
            } catch (err) {
                const errorMessage = err instanceof Error ? err.message : 'An error occurred';
                setError(errorMessage);
                setData(null);
                setIsSuccess(false);
                onError?.(errorMessage);
                return null;
            } finally {
                setIsLoading(false);
                onSettled?.();
            }
        },
        [mutationFn, onSuccess, onError, onSettled]
    );

    const mutate = useCallback(
        async (variables: V) => {
            await mutateAsync(variables);
        },
        [mutateAsync]
    );

    const reset = useCallback(() => {
        setData(null);
        setError(null);
        setIsLoading(false);
        setIsSuccess(false);
    }, []);

    return {
        mutate,
        mutateAsync,
        data,
        error,
        isLoading,
        isError: error !== null,
        isSuccess,
        reset,
    };
}
