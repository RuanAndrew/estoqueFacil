export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      categories: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          nome: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome?: string
        }
        Relationships: []
      }
      products: {
        Row: {
          ativo: boolean
          category_id: string | null
          created_at: string
          current_stock: number
          id: string
          minimum_stock: number
          nome: string
          pack_name: string | null
          pack_size: number | null
          purchase_price: number
          sale_price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          category_id?: string | null
          created_at?: string
          current_stock?: number
          id?: string
          minimum_stock?: number
          nome: string
          pack_name?: string | null
          pack_size?: number | null
          purchase_price?: number
          sale_price?: number
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          category_id?: string | null
          created_at?: string
          current_stock?: number
          id?: string
          minimum_stock?: number
          nome?: string
          pack_name?: string | null
          pack_size?: number | null
          purchase_price?: number
          sale_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          nome: string
          role: Database["public"]["Enums"]["user_role"]
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          id: string
          nome: string
          role?: Database["public"]["Enums"]["user_role"]
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome?: string
          role?: Database["public"]["Enums"]["user_role"]
        }
        Relationships: []
      }
      stock_movement_revisions: {
        Row: {
          changed_at: string
          changed_by: string
          id: string
          movement_id: string
          old_description: string | null
          old_direction: Database["public"]["Enums"]["movement_direction"]
          old_quantity: number
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by: string
          id?: string
          movement_id: string
          old_description?: string | null
          old_direction: Database["public"]["Enums"]["movement_direction"]
          old_quantity: number
        }
        Update: {
          changed_at?: string
          changed_by?: string
          id?: string
          movement_id?: string
          old_description?: string | null
          old_direction?: Database["public"]["Enums"]["movement_direction"]
          old_quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: "stock_movement_revisions_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movement_revisions_movement_id_fkey"
            columns: ["movement_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          cancel_reason: string | null
          canceled_at: string | null
          canceled_by: string | null
          created_at: string
          created_by: string
          description: string | null
          direction: Database["public"]["Enums"]["movement_direction"]
          id: string
          product_id: string
          quantity: number
          type: Database["public"]["Enums"]["movement_type"]
          unit_purchase_price: number | null
          unit_sale_price: number | null
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          cancel_reason?: string | null
          canceled_at?: string | null
          canceled_by?: string | null
          created_at?: string
          created_by: string
          description?: string | null
          direction: Database["public"]["Enums"]["movement_direction"]
          id?: string
          product_id: string
          quantity: number
          type: Database["public"]["Enums"]["movement_type"]
          unit_purchase_price?: number | null
          unit_sale_price?: number | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          cancel_reason?: string | null
          canceled_at?: string | null
          canceled_by?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          direction?: Database["public"]["Enums"]["movement_direction"]
          id?: string
          product_id?: string
          quantity?: number
          type?: Database["public"]["Enums"]["movement_type"]
          unit_purchase_price?: number | null
          unit_sale_price?: number | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_canceled_by_fkey"
            columns: ["canceled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "low_stock_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      low_stock_products: {
        Row: {
          category_id: string | null
          current_stock: number | null
          id: string | null
          minimum_stock: number | null
          nome: string | null
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          current_stock?: number | null
          id?: string | null
          minimum_stock?: number | null
          nome?: string | null
        }
        Update: {
          category_id?: string | null
          current_stock?: number | null
          id?: string | null
          minimum_stock?: number | null
          nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      cancel_movement: {
        Args: { p_movement_id: string; p_reason: string }
        Returns: undefined
      }
      create_product: {
        Args: {
          p_category_id?: string
          p_initial_quantity?: number
          p_minimum_stock?: number
          p_nome: string
          p_pack_name?: string
          p_pack_size?: number
          p_purchase_price?: number
          p_sale_price?: number
        }
        Returns: string
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      movement_direction_for: {
        Args: { p_type: Database["public"]["Enums"]["movement_type"] }
        Returns: Database["public"]["Enums"]["movement_direction"]
      }
      movement_effect: {
        Args: {
          p_direction: Database["public"]["Enums"]["movement_direction"]
          p_quantity: number
        }
        Returns: number
      }
      register_movement: {
        Args: {
          p_description?: string
          p_direction?: Database["public"]["Enums"]["movement_direction"]
          p_product_id: string
          p_quantity: number
          p_type: Database["public"]["Enums"]["movement_type"]
        }
        Returns: string
      }
      update_movement: {
        Args: {
          p_description?: string
          p_direction?: Database["public"]["Enums"]["movement_direction"]
          p_movement_id: string
          p_quantity: number
        }
        Returns: undefined
      }
    }
    Enums: {
      movement_direction: "in" | "out"
      movement_type:
        | "initial_balance"
        | "purchase"
        | "customer_return"
        | "sale"
        | "loss"
        | "supplier_return"
        | "adjustment"
        | "other"
      user_role: "admin" | "manager"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      movement_direction: ["in", "out"],
      movement_type: [
        "initial_balance",
        "purchase",
        "customer_return",
        "sale",
        "loss",
        "supplier_return",
        "adjustment",
        "other",
      ],
      user_role: ["admin", "manager"],
    },
  },
} as const

